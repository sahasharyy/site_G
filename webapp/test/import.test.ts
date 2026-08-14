/**
 * Import gateway tests (contract §9).
 *
 * Every case in the A3 brief has a fixture in test/fixtures/ and an expected
 * verdict. The fixtures are deliberately 25 rows long so that a single bad row
 * lands at 4 % — under the 5 % ceiling — and the difference between "one row
 * journalled" and "the import stops" is actually exercised rather than being
 * swallowed by a three-row file where any fault is 33 %.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { validateImport } from "../src/lib/import";
import type { BaselinePosition, CatalogueBaseline, ValidationResult } from "../src/lib/import";

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name));

/** Codes present in a result, for readable assertions. */
const codes = (r: ValidationResult) => r.issues.map((i) => i.code);
const has = (r: ValidationResult, code: string) => codes(r).includes(code);

/** The 25 articles of the valid feed, as "what is already in the catalogue". */
function baselineFromValidFeed(): CatalogueBaseline {
  const r = validateImport("products", fixture("products_valid.csv"));
  assert.equal(r.verdict, "accepted", "the baseline fixture must itself be valid");
  const positions: BaselinePosition[] = r.rows.map((row) => ({
    article: row.article,
    priceEur: Number(row.values.price_eur),
    lifecycle: row.values.lifecycle,
    inStock: Number(row.values.stock_kyiv || 0) + Number(row.values.stock_transit || 0) > 0,
  }));
  return { positions };
}

const knownArticles = () => baselineFromValidFeed().positions.map((p) => p.article);

// ─────────────────────────────────────────────────────────────────────────────

describe("a correct file", () => {
  test("is accepted with every row intact and no issues", () => {
    const r = validateImport("products", fixture("products_valid.csv"));
    assert.equal(r.verdict, "accepted");
    assert.equal(r.rowsTotal, 25);
    assert.equal(r.rowsAccepted, 25);
    assert.equal(r.rowsRejected, 0);
    assert.deepEqual(r.issues, []);
  });

  test("keeps articles exactly as printed, dots and letters intact", () => {
    const r = validateImport("products", fixture("products_valid.csv"));
    const articles = r.rows.map((x) => x.article);
    assert.ok(articles.includes("115.770.SI.5"));
    assert.ok(articles.includes("241.089.00.1"));
    assert.ok(
      articles.every((a) => typeof a === "string" && a.includes(".")),
      "an article lost its dots — it was treated as a number somewhere"
    );
  });

  test("reads UTF-8 BOM, semicolons and quoted Cyrillic without mangling", () => {
    const r = validateImport("products", fixture("products_valid.csv"));
    const first = r.rows[0];
    assert.equal(first.article, "111.300.00.5");
    assert.ok(first.values.name_uk.startsWith("Geberit Duofix інсталяція"));
    assert.equal(first.values.price_eur, "289.50");
  });
});

describe("Level 1 — the file is refused whole", () => {
  test("a missing #EOF terminator rejects the file", () => {
    const r = validateImport("products", fixture("products_missing_eof.csv"));
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "eof_missing"));
    assert.equal(r.rows.length, 0, "no rows may survive a Level 1 rejection");
  });

  test("columns in the wrong order reject the file", () => {
    const r = validateImport("products", fixture("products_columns_out_of_order.csv"));
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "columns_out_of_order"));
    assert.equal(r.rows.length, 0);
  });

  test("a row count disagreeing with #EOF rejects the file", () => {
    const text = fixture("products_valid.csv").toString("utf8").replace('"#EOF";25', '"#EOF";24');
    const r = validateImport("products", text);
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "eof_count_mismatch"));
  });

  test("a file that is not UTF-8 is rejected rather than imported as mojibake", () => {
    // "Клавіша" in Windows-1251 — valid bytes, invalid UTF-8.
    const cp1251 = Buffer.from([0xca, 0xeb, 0xe0, 0xe2, 0xb3, 0xf8, 0xe0]);
    const r = validateImport("products", cp1251);
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "encoding_not_utf8"));
  });
});

describe("Level 2 — rows are journalled, the run continues", () => {
  test("an article coerced to a number is caught and named", () => {
    const r = validateImport("products", fixture("products_article_as_number.csv"));
    assert.ok(has(r, "article_as_number"));
    assert.equal(r.rowsRejected, 1);
    assert.equal(r.rowsAccepted, 24);
    assert.equal(r.verdict, "accepted", "one bad row in 25 is 4 % — under the 5 % ceiling");
    const issue = r.issues.find((i) => i.code === "article_as_number")!;
    assert.equal(issue.level, 2);
    assert.equal(issue.row, 4);
    assert.match(issue.message, /format the column as text/);
  });

  test("a shifted column is caught by the field count, not silently absorbed", () => {
    const r = validateImport("products", fixture("products_shifted_column.csv"));
    assert.ok(has(r, "column_count_mismatch"));
    assert.equal(r.rowsRejected, 1);
    assert.equal(r.rowsAccepted, 24);
    // The row is refused on its shape alone. No column-level complaints are
    // raised for it: every value is under the wrong heading, so blaming `eta`
    // for holding "active" would send the operator to the wrong column.
    const shiftedRowIssues = r.issues.filter((i) => i.row === 5);
    assert.deepEqual(shiftedRowIssues.map((i) => i.code), ["column_count_mismatch"]);
  });

  test("replaced_by pointing at an unknown article rejects that row", () => {
    const r = validateImport("products", fixture("products_replaced_by_unknown.csv"));
    assert.ok(has(r, "replaced_by_unknown"));
    assert.equal(r.rowsRejected, 1);
    const issue = r.issues.find((i) => i.code === "replaced_by_unknown")!;
    assert.match(issue.message, /999\.999\.99\.9/);
  });

  test("a valid replaced_by inside the same snapshot is accepted", () => {
    const r = validateImport("products", fixture("products_valid.csv"));
    const replaced = r.rows.find((x) => x.values.lifecycle === "replaced");
    assert.ok(replaced, "the valid fixture should contain a replaced position");
    assert.equal(replaced.values.replaced_by, "242.997.00.1");
    assert.ok(!has(r, "replaced_by_unknown"));
  });

  test("more than 5 % rejected rows stops the import regardless", () => {
    // Damage three articles out of 25 = 12 %.
    let text = fixture("products_valid.csv").toString("utf8");
    text = text
      .replace('"115.770.SI.5"', '"115770"')
      .replace('"115.883.SN.1"', '"115883"')
      .replace('"115.788.11.5"', '"115788"');
    const r = validateImport("products", text);
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "too_many_rejected_rows"));
    assert.equal(r.rows.length, 0, "a stopped import must hand back no rows to write");
  });
});

describe("vat_included is a file-wide guard, not a row rule", () => {
  test("a single row with vat_included = 0 refuses the entire file", () => {
    const r = validateImport("products", fixture("products_vat_not_included.csv"));
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "vat_not_included"));
    assert.equal(r.rowsAccepted, 0);
    assert.equal(r.rows.length, 0);
    const issue = r.issues.find((i) => i.code === "vat_not_included")!;
    assert.equal(issue.fatal, true);
  });
});

describe("controlled dictionaries (§6.1)", () => {
  test("a colour outside the dictionary is rejected and named", () => {
    const r = validateImport("attributes", fixture("attributes_value_out_of_dictionary.csv"), {
      knownArticles: knownArticles(),
    });
    assert.ok(has(r, "attr_value_outside_dictionary"));
    const issue = r.issues.find((i) => i.code === "attr_value_outside_dictionary")!;
    assert.match(issue.message, /Білий-хром/);
    assert.equal(issue.column, "attr_value");
  });

  test("a conforming attributes file passes, including repeated compatible_with", () => {
    const r = validateImport("attributes", fixture("attributes_valid.csv"), {
      knownArticles: knownArticles(),
    });
    assert.equal(r.verdict, "accepted");
    assert.equal(r.rowsRejected, 0);
    const compat = r.rows.filter((x) => x.values.attr_key === "compatible_with");
    assert.equal(compat.length, 3);
  });

  test("numeric attributes must be bare numbers in normalised units", () => {
    const bad = fixture("attributes_valid.csv").toString("utf8").replace('"212";"мм"', '"21.2";"см"');
    const r = validateImport("attributes", bad, { knownArticles: knownArticles() });
    assert.ok(has(r, "attr_unit_not_normalised"), "centimetres would break every range facet");
  });

  test("compatible_with must point at an article that exists", () => {
    const bad = fixture("attributes_valid.csv")
      .toString("utf8")
      .replace('"compatible_with";"111.300.00.5"', '"compatible_with";"888.888.88.8"');
    const r = validateImport("attributes", bad, { knownArticles: knownArticles() });
    assert.ok(has(r, "compatible_with_unknown"));
  });

  test("a subordinate file may not reference an article absent from products", () => {
    const bad = fixture("attributes_valid.csv").toString("utf8").replace('"602.130.00.1"', '"777.777.77.7"');
    const r = validateImport("attributes", bad, { knownArticles: knownArticles() });
    assert.ok(has(r, "article_not_in_products"));
  });
});

describe("Level 3 — volume anomalies", () => {
  test("a feed 28 % shorter than the catalogue stops and waits for a human", () => {
    const r = validateImport("products", fixture("products_shrunk.csv"), {
      baseline: baselineFromValidFeed(),
    });
    assert.equal(r.verdict, "needs_confirmation");
    assert.ok(r.anomalies);
    assert.ok(r.anomalies.triggered.includes("position_count_changed"));
    assert.ok(r.anomalies.triggered.includes("positions_disappeared"));
    assert.ok(r.anomalies.positionCountDelta < -0.2);
    // The rows are still handed back: a human may confirm and apply them.
    assert.equal(r.rows.length, 18);
  });

  test("an unchanged feed trips nothing", () => {
    const r = validateImport("products", fixture("products_valid.csv"), {
      baseline: baselineFromValidFeed(),
    });
    assert.equal(r.verdict, "accepted");
    assert.deepEqual(r.anomalies?.triggered, []);
    assert.equal(r.anomalies?.positionCountDelta, 0);
    assert.equal(r.anomalies?.disappearedRatio, 0);
  });

  test("Level 3 measures only the rows that passed Level 2", () => {
    // Damage one article: it is rejected at Level 2, so from Level 3's point of
    // view the position has disappeared. That is the contract's intent — mass
    // row rejection must read as a volume anomaly, not quietly update half the
    // catalogue.
    const text = fixture("products_valid.csv").toString("utf8").replace('"115.770.SI.5"', '"115770"');
    const r = validateImport("products", text, { baseline: baselineFromValidFeed() });
    assert.equal(r.rowsAccepted, 24);
    assert.ok(r.anomalies);
    assert.equal(r.anomalies.disappearedRatio, 1 / 25);
    assert.equal(r.anomalies.positionCountDelta, -1 / 25);
  });

  test("lifecycle is compared case-insensitively against a database baseline", () => {
    // A baseline read from the database carries the Prisma enum, "ACTIVE"; the
    // feed spells it "active". Comparing them raw made every import — including
    // an identical one — look like a catalogue-wide lifecycle change.
    const dbCased = baselineFromValidFeed();
    dbCased.positions = dbCased.positions.map((p) => ({ ...p, lifecycle: p.lifecycle.toUpperCase() }));
    const r = validateImport("products", fixture("products_valid.csv"), { baseline: dbCased });
    assert.equal(r.anomalies?.lifecycleChangedRatio, 0);
    assert.ok(!r.anomalies!.triggered.includes("lifecycle_changed"));
    assert.equal(r.verdict, "accepted");
  });

  test("no baseline means no Level 3 — the first import has nothing to compare against", () => {
    const r = validateImport("products", fixture("products_valid.csv"));
    assert.equal(r.anomalies, undefined);
    assert.equal(r.verdict, "accepted");
  });

  test("a catalogue-wide loss of availability is flagged", () => {
    // Zero every stock column in the feed.
    const text = fixture("products_valid.csv")
      .toString("utf8")
      .split("\r\n")
      .map((line, i) => {
        if (i === 0 || line.startsWith('"#EOF"')) return line;
        const cells = line.split(";");
        if (cells.length < 11) return line;
        cells[4] = "0";
        cells[5] = "0";
        return cells.join(";");
      })
      .join("\r\n");
    const r = validateImport("products", text, { baseline: baselineFromValidFeed() });
    assert.ok(r.anomalies!.triggered.includes("availability_lost"));
    assert.equal(r.verdict, "needs_confirmation");
  });
});

describe("price overrides (§8a.3)", () => {
  test("a sound file still stops for the mandatory preview", () => {
    const r = validateImport("price_overrides", fixture("price_overrides_valid.csv"), {
      knownArticles: knownArticles(),
      currentPrices: new Map([
        ["115.770.SI.5", { priceEur: 142.0, nameUk: "Sigma20" }],
        ["111.300.00.5", { priceEur: 289.5, nameUk: "Duofix" }],
        ["115.883.SN.1", { priceEur: 168.4, nameUk: "Sigma30" }],
        ["500.800.01.2", { priceEur: 318.9, nameUk: "iCon" }],
      ]),
      today: new Date("2026-08-14"),
    });
    assert.equal(r.verdict, "needs_confirmation", "the preview is never skipped");
    assert.equal(r.rowsRejected, 0);
    assert.equal(r.preview?.length, 4);
    const sigma = r.preview!.find((p) => p.article === "115.770.SI.5")!;
    assert.equal(sigma.currentPriceEur, 142.0);
    assert.equal(sigma.newPriceEur, 128.0);
    assert.ok(Math.abs(sigma.deltaRatio! + 0.0986) < 0.001);
    assert.equal(sigma.exceedsThreshold, false);
  });

  test("a slipped decimal point across most of the file blocks it entirely", () => {
    const r = validateImport("price_overrides", fixture("price_overrides_decimal_slip.csv"), {
      knownArticles: knownArticles(),
      currentPrices: new Map([
        ["115.770.SI.5", { priceEur: 142.0, nameUk: "Sigma20" }],
        ["111.300.00.5", { priceEur: 289.5, nameUk: "Duofix" }],
        ["115.883.SN.1", { priceEur: 168.4, nameUk: "Sigma30" }],
        ["500.800.01.2", { priceEur: 318.9, nameUk: "iCon" }],
      ]),
      today: new Date("2026-08-14"),
    });
    assert.equal(r.verdict, "rejected");
    assert.ok(has(r, "price_overrides_blocked"));
    assert.equal(r.rows.length, 0);
    assert.equal(r.preview!.filter((p) => p.exceedsThreshold).length, 3);
  });

  test("one bad row does not swallow the mandatory preview", () => {
    // A hand-written override file is a handful of rows long, so one rejected
    // row out of four is 25 % and would trip the 5 % ceiling meant for
    // machine-generated exports. §8a.3 makes these faults row-level and the
    // preview unconditional.
    const text = fixture("price_overrides_valid.csv").toString("utf8").replace("2026-09-30", "2020-01-01");
    const r = validateImport("price_overrides", text, {
      knownArticles: knownArticles(),
      currentPrices: new Map([
        ["115.770.SI.5", { priceEur: 142.0, nameUk: "Sigma20" }],
        ["111.300.00.5", { priceEur: 289.5, nameUk: "Duofix" }],
        ["115.883.SN.1", { priceEur: 168.4, nameUk: "Sigma30" }],
        ["500.800.01.2", { priceEur: 318.9, nameUk: "iCon" }],
      ]),
      today: new Date("2026-08-14"),
    });
    assert.ok(has(r, "valid_until_in_the_past"));
    assert.ok(!has(r, "too_many_rejected_rows"));
    assert.equal(r.verdict, "needs_confirmation");
    assert.equal(r.rowsRejected, 1);
    assert.equal(r.preview?.length, 3, "the surviving rows must still be previewed");
  });

  test("a line with no current price is journalled, not waved through", () => {
    // The guard failing silently is the failure it exists to prevent: a slipped
    // decimal sails past whenever the current price is unknown.
    const r = validateImport("price_overrides", fixture("price_overrides_decimal_slip.csv"), {
      knownArticles: knownArticles(),
      today: new Date("2026-08-14"),
    });
    assert.equal(r.preview?.length, 4);
    assert.ok(r.preview!.every((p) => p.unverifiable));
    assert.equal(r.issues.filter((i) => i.code === "price_change_unverifiable").length, 4);
    assert.notEqual(r.issues.length, 0, "an unmeasurable price change must never report clean");
  });

  test("valid_until in the past is refused", () => {
    const text = fixture("price_overrides_valid.csv").toString("utf8").replace("2026-09-30", "2026-01-01");
    const r = validateImport("price_overrides", text, {
      knownArticles: knownArticles(),
      today: new Date("2026-08-14"),
    });
    assert.ok(has(r, "valid_until_in_the_past"));
  });

  test("an override for an article absent from products is refused", () => {
    const text = fixture("price_overrides_valid.csv").toString("utf8").replace("115.770.SI.5", "404.404.40.4");
    const r = validateImport("price_overrides", text, {
      knownArticles: knownArticles(),
      today: new Date("2026-08-14"),
    });
    assert.ok(has(r, "article_not_in_products"));
  });
});

describe("the gateway writes nothing", () => {
  test("the module imports no database client", () => {
    const sources = ["validate.ts", "csv.ts", "dictionaries.ts", "index.ts", "types.ts"].map((f) =>
      readFileSync(join(import.meta.dirname, "..", "src", "lib", "import", f), "utf8")
    );
    for (const src of sources) {
      assert.ok(!/from\s+["'].*\/db["']/.test(src), "the validator must not reach for the database");
      assert.ok(!/@prisma\/client|generated\/prisma/.test(src), "the validator must not import Prisma");
    }
  });
});
