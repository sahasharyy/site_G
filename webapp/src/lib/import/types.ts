/**
 * Shared vocabulary for the import gateway (docs/data-contract-v1.2.md §9).
 *
 * Nothing in `src/lib/import/` touches the database. It parses a file, judges
 * it, and hands back a verdict plus the rows that survived. Writing those rows
 * is A4's job, and keeping the two apart is what makes the validator testable
 * without a database at all.
 */

/** The six exchange files (contract §§4–8a). */
export type ImportKind =
  | "products"
  | "categories"
  | "attributes"
  | "media"
  | "translations"
  | "price_overrides";

/**
 * What the gateway decided.
 *
 * `needs_confirmation` is not a soft failure — it means the file is
 * structurally sound but a human has to look before it is applied. Level 3
 * anomalies land here, and every `price_overrides` file lands here by rule
 * (contract §8a.3: the preview is mandatory, never skipped).
 */
export type Verdict = "accepted" | "needs_confirmation" | "rejected";

/** Which of the three validation levels raised an issue. */
export type Level = 1 | 2 | 3;

export interface ValidationIssue {
  level: Level;
  /** Stable machine-readable identifier, e.g. `article_as_number`. */
  code: string;
  /** 1-based index among data rows: the header and `#EOF` are not counted. */
  row?: number;
  column?: string;
  article?: string;
  message: string;
  /**
   * True when this single issue rejects the whole file rather than one row.
   * `vat_included ≠ 1` is the case the contract calls out explicitly (§9).
   */
  fatal?: boolean;
}

/** A data row that passed Level 2, with values already coerced. */
export interface ParsedRow {
  /** 1-based index among data rows, for cross-referencing the journal. */
  row: number;
  article: string;
  values: Record<string, string>;
}

export interface ProductRow extends ParsedRow {
  nameUk: string;
  priceEur: number;
  stockKyiv: number;
  stockTransit: number;
  eta: string | null;
  lifecycle: "active" | "discontinued" | "replaced";
  replacedBy: string | null;
  unit: string;
  updatedAt: string;
}

export interface PriceOverrideRow extends ParsedRow {
  priceEur: number;
  validUntil: string | null;
  rateOverride: number | null;
  comment: string | null;
}

/**
 * One line of the mandatory price-override preview (contract §8a.3): what the
 * position costs now, what the file would make it cost, and by how much.
 */
export interface PriceOverridePreviewLine {
  row: number;
  article: string;
  nameUk: string | null;
  currentPriceEur: number | null;
  newPriceEur: number;
  /** Signed fraction, e.g. `-0.0986` for a 9.86 % reduction. Null when the
   *  current price is unknown and the change therefore cannot be measured. */
  deltaRatio: number | null;
  /** True when |deltaRatio| exceeds 30 % and the line needs re-confirmation. */
  exceedsThreshold: boolean;
  /**
   * True when there is no current price to compare against, so the 30 % guard
   * could not run on this line. Such a line is never silently waved through —
   * it is journalled and shown in the preview as unchecked. Without this, a
   * slipped decimal point sails past the guard whenever the caller forgot to
   * supply current prices, which is the exact failure the guard exists to stop.
   */
  unverifiable: boolean;
}

/** One catalogue position as it stands *before* this import. */
export interface BaselinePosition {
  article: string;
  priceEur: number;
  lifecycle: string;
  /** Any stock at all, across warehouses. */
  inStock: boolean;
}

/**
 * State the Level 3 checks measure against. Supplied by the caller — A4 reads
 * it from the database — so that this module stays free of Prisma.
 */
export interface CatalogueBaseline {
  positions: BaselinePosition[];
}

export interface ValidationContext {
  /**
   * Catalogue state before the import. Absent on the very first import, in
   * which case Level 3 is skipped: there is nothing to compare against, and
   * "the catalogue grew by ∞ %" is not a useful anomaly.
   */
  baseline?: CatalogueBaseline;
  /**
   * Articles known to exist in `products`. Subordinate files are checked
   * against this, as are `replaced_by` and `compatible_with` (contract §9).
   * For a `products` file the articles inside the file itself are added to
   * this set, since the feed is a full snapshot.
   */
  knownArticles?: Iterable<string>;
  /** Current EUR price per article, for the price-override preview. */
  currentPrices?: Map<string, { priceEur: number; nameUk: string }>;
  /** Overridable so tests are not time-dependent. */
  today?: Date;
}

/** Level 3 figures, reported whether or not they crossed a threshold. */
export interface AnomalyReport {
  /** Signed fraction: positions in file vs positions in baseline. */
  positionCountDelta: number;
  /** Signed fraction: mean price in file vs mean price in baseline. */
  averagePriceDelta: number;
  /** Fraction of the baseline catalogue that went from in stock to zero. */
  lostAvailabilityRatio: number;
  /** Fraction of baseline positions whose lifecycle changed. */
  lifecycleChangedRatio: number;
  /** Fraction of baseline positions absent from this file. */
  disappearedRatio: number;
  /** Codes of the checks that crossed their threshold. */
  triggered: string[];
}

export interface ValidationResult {
  kind: ImportKind;
  verdict: Verdict;
  issues: ValidationIssue[];
  rowsTotal: number;
  rowsAccepted: number;
  rowsRejected: number;
  /** Rows that passed Level 2. Empty when the file was rejected outright. */
  rows: ParsedRow[];
  /** Present for `products` when a baseline was supplied. */
  anomalies?: AnomalyReport;
  /** Present for `price_overrides`: the table a human confirms. */
  preview?: PriceOverridePreviewLine[];
}
