/**
 * Import gateway — parsing and validation only (contract §9).
 *
 * Files do not reach the database directly. They are parsed here, judged
 * against the three validation levels, and returned with a verdict and a
 * journal. Applying the surviving rows, snapshotting and rollback belong to
 * A4; keeping them apart is what lets every rule below be tested without a
 * database.
 */

export { validateImport } from "./validate";
export { parseCsv, decodeUtf8 } from "./csv";
export { applyImport, logRejectedImport, ImportApplyError } from "./apply";
export type { ApplyOptions, ApplyOutcome } from "./apply";
export { applyPriceOverrides, clearPriceOverride, listActiveOverrides } from "./price-overrides";
export type { ApplyPriceOverridesOptions } from "./price-overrides";
export { createSnapshot, restoreSnapshot, NO_SEARCH_INDEX } from "./snapshot";
export type { SearchIndexSnapshotter, SnapshotState, Db } from "./snapshot";
export { normalizeArticle, buildProductSlug, buildCategorySlug, disambiguate } from "./identity";
export {
  ANOMALY_THRESHOLDS,
  ATTRIBUTE_KEYS,
  COMPATIBILITY_KEY,
  CONTROLLED_VALUES,
  FILE_COLUMNS,
  LIFECYCLE_VALUES,
  MAX_CATEGORY_DEPTH,
  MAX_REJECTED_ROW_RATIO,
  MEDIA_TYPE_VALUES,
  NUMERIC_ATTRIBUTES,
  PRICE_OVERRIDE_THRESHOLDS,
  ROW_IDENTITY,
  TRANSLATION_FIELDS,
  TRANSLATION_LOCALES,
  UNIT_VALUES,
} from "./dictionaries";
export type {
  AnomalyReport,
  BaselinePosition,
  CatalogueBaseline,
  ImportKind,
  Level,
  ParsedRow,
  PriceOverridePreviewLine,
  ValidationContext,
  ValidationIssue,
  ValidationResult,
  Verdict,
} from "./types";
