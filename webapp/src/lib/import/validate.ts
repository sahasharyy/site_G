/**
 * The three-level validation gateway (contract §9).
 *
 * Level 1 judges the file: encoding, column set and order, the `#EOF`
 * terminator and the row count it declares. Any fault here rejects the file
 * whole — a file whose columns have slid by one is plausible row by row and
 * catastrophic in aggregate.
 *
 * Level 2 judges rows. It does not stop at the first fault; it journals every
 * one, because an operator fixing an export needs the whole list, not the first
 * line of it. Two rules break that pattern deliberately: `vat_included ≠ 1`
 * rejects the entire file (a catalogue silently imported 20 % wrong is worse
 * than no import), and more than 5 % of rows rejected stops the run.
 *
 * Level 3 judges the file against the catalogue as it stands, and runs **only
 * on the rows that survived Level 2**. That ordering is in the contract and it
 * matters: if mass row rejection did not register as a volume anomaly, a
 * half-broken export would quietly update half the catalogue.
 *
 * Nothing here writes to the database.
 */

import { parseCsv } from "./csv";
import {
  ANOMALY_THRESHOLDS,
  ATTRIBUTE_KEYS,
  COMPATIBILITY_KEY,
  CONTROLLED_VALUES,
  FILE_COLUMNS,
  LIFECYCLE_VALUES,
  MAX_CATEGORY_DEPTH,
  MAX_REJECTED_ROW_RATIO,
  MEDIA_TYPE_VALUES,
  ROW_IDENTITY,
  NUMERIC_ATTRIBUTES,
  PRICE_OVERRIDE_THRESHOLDS,
  TRANSLATION_FIELDS,
  TRANSLATION_LOCALES,
  UNIT_VALUES,
} from "./dictionaries";
import type {
  AnomalyReport,
  CatalogueBaseline,
  ImportKind,
  ParsedRow,
  PriceOverridePreviewLine,
  ValidationContext,
  ValidationIssue,
  ValidationResult,
} from "./types";

// ── Field helpers ────────────────────────────────────────────────────────────

const DECIMAL = /^-?\d+(\.\d+)?$/;
const INTEGER = /^-?\d+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** What Excel leaves behind when it decides an article is a number. */
const SCIENTIFIC = /^-?\d(\.\d+)?[eE][+-]?\d+$/;

function isBlank(v: string | undefined): boolean {
  return v === undefined || v.trim() === "";
}

function decimalPlaces(v: string): number {
  const dot = v.indexOf(".");
  return dot === -1 ? 0 : v.length - dot - 1;
}

function isValidDate(v: string): boolean {
  if (!DATE.test(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Detect an article that has been damaged into a number or a date.
 *
 * The contract names this as the single most common cause of a broken import:
 * a file opened and saved in Excel turns `115.770.SI.5` into a float or
 * `241.089.00.1` into a date. A genuine article carries several dots and at
 * least one non-digit group, so anything that parses cleanly as one number or
 * one date is damage, not data.
 */
function articleDamage(article: string): "article_as_number" | "article_as_date" | null {
  if (DECIMAL.test(article) || SCIENTIFIC.test(article)) return "article_as_number";
  if (DATE.test(article)) return "article_as_date";
  return null;
}

// ── Level 1 ──────────────────────────────────────────────────────────────────

function validateStructure(
  kind: ImportKind,
  header: string[],
  rowCount: number,
  declaredCount: number | null
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const expected = FILE_COLUMNS[kind];

  if (header.length !== expected.length || header.some((h, i) => h !== expected[i])) {
    const sameSet =
      header.length === expected.length && [...header].sort().join("|") === [...expected].sort().join("|");
    issues.push({
      level: 1,
      code: sameSet ? "columns_out_of_order" : "column_set_mismatch",
      fatal: true,
      message: sameSet
        ? `Колонки в неправильному порядку. Очікується: ${expected.join(";")}. Отримано: ${header.join(";")}`
        : `Набір колонок не відповідає контракту. Очікується: ${expected.join(";")}. Отримано: ${header.join(";")}`,
    });
  }

  if (declaredCount === null) {
    issues.push({
      level: 1,
      code: "eof_missing",
      fatal: true,
      message: 'Файл не закінчується контрольним рядком "#EOF";<кількість рядків>',
    });
  } else if (!Number.isNaN(declaredCount) && declaredCount !== rowCount) {
    issues.push({
      level: 1,
      code: "eof_count_mismatch",
      fatal: true,
      message: `#EOF оголошує рядків даних: ${declaredCount}, у файлі їх: ${rowCount}`,
    });
  }

  return issues;
}

// ── Level 2 ──────────────────────────────────────────────────────────────────

interface RowContext {
  row: number;
  cells: Record<string, string>;
  known: Set<string>;
  ctx: ValidationContext;
  push: (issue: Omit<ValidationIssue, "level" | "row">) => void;
}

function validateProductsRow(r: RowContext): boolean {
  const { cells, push } = r;
  let ok = true;
  const fail = (code: string, message: string, column?: string) => {
    push({ code, message, column, article: cells.article });
    ok = false;
  };

  if (isBlank(cells.name_uk)) fail("name_missing", "name_uk обов'язкове", "name_uk");
  else if (cells.name_uk.trim().length < 3 || cells.name_uk.trim().length > 255)
    fail("name_length", "name_uk має бути від 3 до 255 символів", "name_uk");

  const price = cells.price_eur?.trim() ?? "";
  if (!DECIMAL.test(price)) fail("price_not_a_number", `price_eur "${price}" — не число`, "price_eur");
  else if (Number(price) <= 0) fail("price_not_positive", `price_eur має бути > 0, отримано ${price}`, "price_eur");
  else if (decimalPlaces(price) > 2)
    fail("price_precision", `price_eur має мати не більше двох знаків після коми, отримано ${price}`, "price_eur");

  for (const col of ["stock_kyiv", "stock_transit"] as const) {
    const v = cells[col]?.trim() ?? "";
    if (v === "") continue; // empty means 0 (contract §4)
    if (!INTEGER.test(v)) fail("stock_not_an_integer", `${col} "${v}" — не ціле число`, col);
    else if (Number(v) < 0) fail("stock_negative", `${col} має бути ≥ 0, отримано ${v}`, col);
  }

  const eta = cells.eta?.trim() ?? "";
  if (eta !== "" && !isValidDate(eta)) fail("date_invalid", `eta "${eta}" — не дата у форматі РРРР-ММ-ДД`, "eta");

  const updatedAt = cells.updated_at?.trim() ?? "";
  if (updatedAt === "") fail("updated_at_missing", "updated_at обов'язкове", "updated_at");
  else if (!isValidDate(updatedAt))
    fail("date_invalid", `updated_at "${updatedAt}" — не дата у форматі РРРР-ММ-ДД`, "updated_at");

  const lifecycle = cells.lifecycle?.trim() ?? "";
  if (!(LIFECYCLE_VALUES as readonly string[]).includes(lifecycle))
    fail("lifecycle_unknown", `lifecycle "${lifecycle}" не входить до ${LIFECYCLE_VALUES.join(" | ")}`, "lifecycle");

  const replacedBy = cells.replaced_by?.trim() ?? "";
  if (lifecycle === "replaced" && replacedBy === "")
    fail("replaced_without_successor", "lifecycle = replaced вимагає replaced_by", "replaced_by");
  if (replacedBy !== "" && !r.known.has(replacedBy))
    fail(
      "replaced_by_unknown",
      `replaced_by "${replacedBy}" немає серед products`,
      "replaced_by"
    );

  const unit = cells.unit?.trim() ?? "";
  if (!(UNIT_VALUES as readonly string[]).includes(unit))
    fail("unit_unknown", `unit "${unit}" не входить до ${UNIT_VALUES.join(" | ")}`, "unit");

  return ok;
}

function validateCategoriesRow(r: RowContext): boolean {
  const { cells, push } = r;
  let ok = true;
  const fail = (code: string, message: string, column?: string) => {
    push({ code, message, column, article: cells.article });
    ok = false;
  };

  const path = cells.category_path?.trim() ?? "";
  if (path === "") fail("category_path_missing", "category_path обов'язкове", "category_path");
  else {
    const segments = path.split("/");
    if (segments.length > MAX_CATEGORY_DEPTH)
      fail(
        "category_too_deep",
        `category_path має рівнів: ${segments.length}, максимум ${MAX_CATEGORY_DEPTH}`,
        "category_path"
      );
    if (segments.some((s) => s.trim() === ""))
      fail("category_path_empty_segment", `category_path "${path}" містить порожній рівень`, "category_path");
  }

  const spare = cells.is_spare_part?.trim() ?? "";
  if (spare !== "0" && spare !== "1")
    fail("is_spare_part_invalid", `is_spare_part має бути 0 або 1, отримано "${spare}"`, "is_spare_part");

  return ok;
}

function validateAttributesRow(r: RowContext): boolean {
  const { cells, push } = r;
  let ok = true;
  const fail = (code: string, message: string, column?: string) => {
    push({ code, message, column, article: cells.article });
    ok = false;
  };

  const key = cells.attr_key?.trim() ?? "";
  const value = cells.attr_value?.trim() ?? "";
  const unit = cells.unit?.trim() ?? "";

  if (!ATTRIBUTE_KEYS.includes(key)) {
    fail("attr_key_unknown", `attr_key "${key}" немає у словнику ключів`, "attr_key");
    return ok;
  }
  if (value === "") {
    fail("attr_value_missing", "attr_value обов'язкове", "attr_value");
    return ok;
  }

  if (key in CONTROLLED_VALUES) {
    if (!CONTROLLED_VALUES[key].includes(value))
      fail(
        "attr_value_outside_dictionary",
        `attr_value "${value}" не входить до контрольованого словника для ${key}`,
        "attr_value"
      );
    if (unit !== "") fail("attr_unit_unexpected", `${key} не має одиниці виміру, отримано "${unit}"`, "unit");
  } else if (key in NUMERIC_ATTRIBUTES) {
    if (!DECIMAL.test(value))
      fail("attr_value_not_a_number", `${key} має бути числом без одиниць, отримано "${value}"`, "attr_value");
    const expectedUnit = NUMERIC_ATTRIBUTES[key];
    if (unit !== expectedUnit)
      fail(
        "attr_unit_not_normalised",
        `${key} має бути в "${expectedUnit}", отримано "${unit}"`,
        "unit"
      );
  } else if (key === COMPATIBILITY_KEY) {
    if (!r.known.has(value))
      fail("compatible_with_unknown", `compatible_with "${value}" немає серед products`, "attr_value");
    if (unit !== "") fail("attr_unit_unexpected", `${key} не має одиниці виміру, отримано "${unit}"`, "unit");
  }

  return ok;
}

function validateMediaRow(r: RowContext): boolean {
  const { cells, push } = r;
  let ok = true;
  const fail = (code: string, message: string, column?: string) => {
    push({ code, message, column, article: cells.article });
    ok = false;
  };

  const url = cells.url?.trim() ?? "";
  if (url === "") fail("url_missing", "url обов'язкове", "url");
  else {
    // Cyrillic and spaces in a file path break mirroring and CDN URLs
    // (contract §7), so the path must stay inside plain ASCII.
    if (/[^\x20-\x7E]/.test(url) || /\s/.test(url))
      fail("url_not_ascii", `url "${url}" має містити лише ASCII і без пробілів`, "url");
    // "Пряме посилання" (contract §7) is a web address. Anything else — a
    // javascript:, data: or file: link — would be printed into the product
    // page as a link a customer can click (threat assessment).
    else if (!isWebUrl(url))
      fail("url_not_http", `url "${url}" має бути посиланням http:// або https://`, "url");
  }

  const sort = cells.sort_order?.trim() ?? "";
  if (!INTEGER.test(sort)) fail("sort_order_not_an_integer", `sort_order "${sort}" — не ціле число`, "sort_order");
  else if (Number(sort) < 1) fail("sort_order_out_of_range", "sort_order починається з 1", "sort_order");

  const type = cells.type?.trim() ?? "";
  if (!(MEDIA_TYPE_VALUES as readonly string[]).includes(type))
    fail("media_type_unknown", `type "${type}" не входить до ${MEDIA_TYPE_VALUES.join(" | ")}`, "type");

  return ok;
}

function validateTranslationsRow(r: RowContext): boolean {
  const { cells, push } = r;
  let ok = true;
  const fail = (code: string, message: string, column?: string) => {
    push({ code, message, column, article: cells.article });
    ok = false;
  };

  const locale = cells.locale?.trim() ?? "";
  if (!(TRANSLATION_LOCALES as readonly string[]).includes(locale))
    fail(
      "locale_unknown",
      `locale "${locale}" не входить до ${TRANSLATION_LOCALES.join(" | ")} — українська назва йде в products.name_uk`,
      "locale"
    );

  const field = cells.field?.trim() ?? "";
  if (!(TRANSLATION_FIELDS as readonly string[]).includes(field))
    fail("field_unknown", `field "${field}" не входить до ${TRANSLATION_FIELDS.join(" | ")}`, "field");

  if (isBlank(cells.value)) fail("value_missing", "value обов'язкове", "value");

  return ok;
}

function validatePriceOverridesRow(r: RowContext): boolean {
  const { cells, push, ctx } = r;
  let ok = true;
  const fail = (code: string, message: string, column?: string) => {
    push({ code, message, column, article: cells.article });
    ok = false;
  };

  const price = cells.price_eur?.trim() ?? "";
  if (!DECIMAL.test(price)) fail("price_not_a_number", `price_eur "${price}" — не число`, "price_eur");
  else if (Number(price) <= 0) fail("price_not_positive", `price_eur має бути > 0, отримано ${price}`, "price_eur");
  else if (decimalPlaces(price) > 2)
    fail("price_precision", `price_eur має мати не більше двох знаків після коми, отримано ${price}`, "price_eur");

  const validUntil = cells.valid_until?.trim() ?? "";
  if (validUntil !== "") {
    if (!isValidDate(validUntil))
      fail("date_invalid", `valid_until "${validUntil}" — не дата у форматі РРРР-ММ-ДД`, "valid_until");
    else if (validUntil < dateOnly(ctx.today ?? new Date()))
      fail("valid_until_in_the_past", `valid_until ${validUntil} уже минула`, "valid_until");
  }

  const rate = cells.rate_override?.trim() ?? "";
  if (rate !== "") {
    if (!DECIMAL.test(rate)) fail("rate_not_a_number", `rate_override "${rate}" — не число`, "rate_override");
    else if (Number(rate) <= 0) fail("rate_not_positive", "rate_override має бути > 0", "rate_override");
  }

  return ok;
}

const ROW_VALIDATORS: Record<ImportKind, (r: RowContext) => boolean> = {
  products: validateProductsRow,
  categories: validateCategoriesRow,
  attributes: validateAttributesRow,
  media: validateMediaRow,
  translations: validateTranslationsRow,
  price_overrides: validatePriceOverridesRow,
};

// ── Level 3 ──────────────────────────────────────────────────────────────────

function detectAnomalies(rows: ParsedRow[], baseline: CatalogueBaseline): AnomalyReport {
  const base = baseline.positions;
  const baseCount = base.length;
  const byArticle = new Map(base.map((p) => [p.article, p]));

  const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);

  const positionCountDelta = baseCount === 0 ? 0 : (rows.length - baseCount) / baseCount;

  const priced = rows
    .map((r) => Number(r.values.price_eur))
    .filter((n) => Number.isFinite(n));
  const meanNew = priced.length ? priced.reduce((a, b) => a + b, 0) / priced.length : 0;
  const meanOld = baseCount ? base.reduce((a, p) => a + p.priceEur, 0) / baseCount : 0;
  const averagePriceDelta = meanOld === 0 ? 0 : (meanNew - meanOld) / meanOld;

  let lostAvailability = 0;
  let lifecycleChanged = 0;
  const seen = new Set<string>();

  for (const r of rows) {
    seen.add(r.article);
    const prev = byArticle.get(r.article);
    if (!prev) continue;

    const kyiv = Number(r.values.stock_kyiv || "0");
    const transit = Number(r.values.stock_transit || "0");
    const nowInStock = (Number.isFinite(kyiv) ? kyiv : 0) + (Number.isFinite(transit) ? transit : 0) > 0;
    if (prev.inStock && !nowInStock) lostAvailability++;

    // Compared case-insensitively: the feed spells lifecycle in lower case
    // ("active"), a baseline read from the database carries the Prisma enum
    // ("ACTIVE"). Comparing them raw makes every import look like a
    // catalogue-wide lifecycle change.
    if (prev.lifecycle.trim().toLowerCase() !== (r.values.lifecycle ?? "").trim().toLowerCase())
      lifecycleChanged++;
  }

  const disappeared = base.filter((p) => !seen.has(p.article)).length;

  const report: AnomalyReport = {
    positionCountDelta,
    averagePriceDelta,
    lostAvailabilityRatio: ratio(lostAvailability, baseCount),
    lifecycleChangedRatio: ratio(lifecycleChanged, baseCount),
    disappearedRatio: ratio(disappeared, baseCount),
    triggered: [],
  };

  if (Math.abs(report.positionCountDelta) > ANOMALY_THRESHOLDS.positionCount)
    report.triggered.push("position_count_changed");
  if (Math.abs(report.averagePriceDelta) > ANOMALY_THRESHOLDS.averagePrice)
    report.triggered.push("average_price_changed");
  if (report.lostAvailabilityRatio > ANOMALY_THRESHOLDS.lostAvailability)
    report.triggered.push("availability_lost");
  if (report.lifecycleChangedRatio > ANOMALY_THRESHOLDS.lifecycleChanged)
    report.triggered.push("lifecycle_changed");
  if (report.disappearedRatio > ANOMALY_THRESHOLDS.disappeared) report.triggered.push("positions_disappeared");

  return report;
}

// ── Price-override preview ───────────────────────────────────────────────────

function buildPreview(rows: ParsedRow[], ctx: ValidationContext): PriceOverridePreviewLine[] {
  const current = ctx.currentPrices ?? new Map();
  return rows.map((r) => {
    const now = current.get(r.article);
    const newPrice = Number(r.values.price_eur);
    const deltaRatio = now && now.priceEur !== 0 ? (newPrice - now.priceEur) / now.priceEur : null;
    return {
      row: r.row,
      article: r.article,
      nameUk: now?.nameUk ?? null,
      currentPriceEur: now?.priceEur ?? null,
      newPriceEur: newPrice,
      deltaRatio,
      exceedsThreshold: deltaRatio !== null && Math.abs(deltaRatio) > PRICE_OVERRIDE_THRESHOLDS.line,
      unverifiable: deltaRatio === null,
    };
  });
}

// ── Entry point ──────────────────────────────────────────────────────────────

/**
 * Parse and judge one exchange file. Never touches the database.
 *
 * @param kind    which of the six files this is
 * @param input   raw bytes (preferred, so encoding can be checked) or text
 * @param ctx     baseline catalogue, known articles and current prices
 */
export function validateImport(
  kind: ImportKind,
  input: Buffer | Uint8Array | string,
  ctx: ValidationContext = {}
): ValidationResult {
  const issues: ValidationIssue[] = [];
  const reject = (rowsTotal = 0): ValidationResult => ({
    kind,
    verdict: "rejected",
    issues,
    rowsTotal,
    rowsAccepted: 0,
    rowsRejected: rowsTotal,
    rows: [],
  });

  // ── Level 1 ──
  const parsed = parseCsv(input);
  if (!parsed.ok) {
    issues.push(...parsed.issues.map((i) => ({ level: 1 as const, code: i.code, message: i.message, fatal: true })));
    return reject();
  }
  issues.push(
    ...parsed.issues.map((i) => ({ level: 1 as const, code: i.code, message: i.message, fatal: true }))
  );

  const { header, rows: rawRows, declaredCount } = parsed.file;
  issues.push(...validateStructure(kind, header, rawRows.length, declaredCount));
  if (issues.some((i) => i.level === 1)) return reject(rawRows.length);

  // ── Level 2 ──
  const columns = FILE_COLUMNS[kind];
  const toCells = (cells: string[]) => {
    const o: Record<string, string> = {};
    columns.forEach((c, i) => (o[c] = cells[i] ?? ""));
    return o;
  };

  // First pass: articles present in this file. A `products` file is a full
  // snapshot, so its own articles are legitimate targets for `replaced_by`.
  const known = new Set<string>(ctx.knownArticles ?? []);
  if (kind === "products") {
    for (const cells of rawRows) {
      const a = (cells[0] ?? "").trim();
      if (a !== "") known.add(a);
    }
  }

  const identity = ROW_IDENTITY[kind];
  const seenIdentities = new Set<string>();
  const accepted: ParsedRow[] = [];
  let rejected = 0;
  let fileFatal = false;

  for (let i = 0; i < rawRows.length; i++) {
    const rowNo = i + 1;
    const cells = toCells(rawRows[i]);
    const article = (cells.article ?? "").trim();
    let rowOk = true;

    const push = (issue: Omit<ValidationIssue, "level" | "row">) =>
      issues.push({ level: 2, row: rowNo, ...issue });

    // Column count is checked per row: a row missing one field shifts every
    // value after it into the wrong column, which reads as valid data.
    //
    // When it fires, the per-column checks below are skipped: every value is
    // sitting under the wrong heading, so complaining that `eta` is not a date
    // would point the operator at a column that is not the problem.
    const readable = rawRows[i].length === columns.length;
    if (!readable) {
      push({
        code: "column_count_mismatch",
        article,
        message: `У рядку полів: ${rawRows[i].length}, очікується ${columns.length} — зсунута колонка`,
      });
      rowOk = false;
    }

    if (article === "") {
      push({ code: "article_missing", message: "article обов'язковий", column: "article" });
      rowOk = false;
    } else {
      const damage = articleDamage(article);
      if (damage) {
        push({
          code: damage,
          article,
          column: "article",
          message:
            damage === "article_as_number"
              ? `article "${article}" перетворено на число — перед експортом задайте колонці текстовий формат`
              : `article "${article}" перетворено на дату — перед експортом задайте колонці текстовий формат`,
        });
        rowOk = false;
      }
      // Uniqueness is per file kind: `products` allows one row per article,
      // `attributes` one per article+key+value, and so on.
      // Joined on NUL, which cannot occur in a CSV field, so a composite key
      // can never be forged by a value that happens to contain the separator.
      const key = identity.map((c) => (cells[c] ?? "").trim()).join("\u0000");
      if (seenIdentities.has(key)) {
        push({
          code: identity.length === 1 ? "article_duplicate" : "row_duplicate",
          article,
          column: "article",
          message:
            identity.length === 1
              ? `article "${article}" трапляється більше одного разу`
              : `${identity.join(" + ")} "${identity.map((c) => (cells[c] ?? "").trim()).join(" / ")}" трапляється більше одного разу`,
        });
        rowOk = false;
      }
      seenIdentities.add(key);

      // Subordinate files may only reference articles that exist in products.
      if (kind !== "products" && !known.has(article)) {
        push({
          code: "article_not_in_products",
          article,
          column: "article",
          message: `article "${article}" немає серед products`,
        });
        rowOk = false;
      }
    }

    // `vat_included` is a file-wide guard, not a row rule (contract §4): if the
    // accounting system ever starts exporting net prices, the whole file must
    // be refused rather than imported 20 % wrong.
    if (kind === "products") {
      const vat = (cells.vat_included ?? "").trim();
      if (vat !== "1") {
        issues.push({
          level: 2,
          row: rowNo,
          code: "vat_not_included",
          column: "vat_included",
          article,
          fatal: true,
          message: `vat_included = "${vat}", очікується константа 1 — файл відхилено повністю`,
        });
        fileFatal = true;
        rowOk = false;
      }
    }

    // Journal every column fault, not just the first — an operator repairing an
    // export needs the whole list. Skipped only when the row is unreadable.
    if (readable) {
      const columnsOk = ROW_VALIDATORS[kind]({ row: rowNo, cells, known, ctx, push });
      rowOk = rowOk && columnsOk;
    }

    if (rowOk) accepted.push({ row: rowNo, article, values: cells });
    else rejected++;
  }

  if (fileFatal) {
    return { kind, verdict: "rejected", issues, rowsTotal: rawRows.length, rowsAccepted: 0, rowsRejected: rawRows.length, rows: [] };
  }

  // The 5 % ceiling guards machine-generated exports, where a burst of bad rows
  // means the export itself is broken. `price_overrides` is written by hand and
  // is a handful of rows long, so one rejected row out of four is 25 % and would
  // trip it every time — and the contract makes that file's faults row-level and
  // its preview unconditional (§8a.3). Its own guard is the 25 %-over-threshold
  // rule below.
  const rejectedRatio = rawRows.length === 0 ? 0 : rejected / rawRows.length;
  if (kind !== "price_overrides" && rejectedRatio > MAX_REJECTED_ROW_RATIO) {
    issues.push({
      level: 2,
      code: "too_many_rejected_rows",
      fatal: true,
      message: `Відхилено ${(rejectedRatio * 100).toFixed(1)} % рядків, межа — ${MAX_REJECTED_ROW_RATIO * 100} % — імпорт зупинено`,
    });
    return {
      kind,
      verdict: "rejected",
      issues,
      rowsTotal: rawRows.length,
      rowsAccepted: accepted.length,
      rowsRejected: rejected,
      rows: [],
    };
  }

  const result: ValidationResult = {
    kind,
    verdict: "accepted",
    issues,
    rowsTotal: rawRows.length,
    rowsAccepted: accepted.length,
    rowsRejected: rejected,
    rows: accepted,
  };

  // ── Level 3, on the rows that survived Level 2 ──
  if (kind === "products" && ctx.baseline && ctx.baseline.positions.length > 0) {
    result.anomalies = detectAnomalies(accepted, ctx.baseline);
    if (result.anomalies.triggered.length > 0) {
      for (const code of result.anomalies.triggered) {
        issues.push({
          level: 3,
          code,
          message: `Аномалія обсягу: ${code} — імпорт зупинено до підтвердження людиною`,
        });
      }
      result.verdict = "needs_confirmation";
    }
  }

  // ── Price overrides: preview is mandatory, never skipped (contract §8a.3) ──
  if (kind === "price_overrides") {
    result.preview = buildPreview(accepted, ctx);
    const flagged = result.preview.filter((p) => p.exceedsThreshold).length;
    const flaggedRatio = result.preview.length === 0 ? 0 : flagged / result.preview.length;

    for (const line of result.preview.filter((p) => p.exceedsThreshold)) {
      issues.push({
        level: 2,
        row: line.row,
        article: line.article,
        code: "price_change_over_threshold",
        message: `Ціна змінюється на ${(line.deltaRatio! * 100).toFixed(1)} % — понад ${PRICE_OVERRIDE_THRESHOLDS.line * 100} %, потрібне друге підтвердження`,
      });
    }

    // A line with no current price to compare against is reported, never
    // waved through: an unmeasurable change is the one a slipped decimal hides
    // behind. The guard failing silently would defeat its own purpose.
    for (const line of result.preview.filter((p) => p.unverifiable)) {
      issues.push({
        level: 2,
        row: line.row,
        article: line.article,
        code: "price_change_unverifiable",
        message: `Поточна ціна для "${line.article}" невідома — перевірку на ${PRICE_OVERRIDE_THRESHOLDS.line * 100} % до цього рядка застосувати не вдалося`,
      });
    }

    if (flaggedRatio > PRICE_OVERRIDE_THRESHOLDS.file) {
      issues.push({
        level: 3,
        code: "price_overrides_blocked",
        fatal: true,
        message: `${(flaggedRatio * 100).toFixed(1)} % рядків перевищують поріг ${PRICE_OVERRIDE_THRESHOLDS.line * 100} % — файл пошкоджений і не може бути застосований`,
      });
      result.verdict = "rejected";
      result.rows = [];
    } else {
      result.verdict = "needs_confirmation";
    }
  }

  return result;
}

/** An absolute http(s) address with a host — what a media link may be. */
export function isWebUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (u.protocol === "https:" || u.protocol === "http:") && u.hostname !== "";
  } catch {
    return false;
  }
}
