/**
 * Controlled vocabularies (contract §6.1) and the column layouts of the six
 * exchange files (§§4–8a).
 *
 * The vocabularies exist because free text destroys faceted search quietly:
 * `білий/хром`, `хром/білий` and `Білий-хром` become three separate facets and
 * nobody notices until the filter is useless. A value outside the dictionary is
 * rejected at Level 2 and journalled, which forces the dictionary to be widened
 * deliberately rather than filled with rubbish.
 */

import type { ImportKind } from "./types";

/** Faceted attributes, §6.1. */
export const CONTROLLED_VALUES: Record<string, readonly string[]> = {
  color: [
    "білий",
    "чорний",
    "хром",
    "хром_мат",
    "чорний_мат",
    "білий_альпін",
    "нержавіюча_сталь",
    "скло_біле",
    "скло_чорне",
    "піщаний",
    "умбра",
  ],
  material: ["пластик", "метал", "нержавіюча_сталь", "латунь", "скло", "кераміка", "дюропласт", "композит"],
  mounting_type: ["прихований", "настінний", "підлоговий", "підвісний", "вбудований", "накладний"],
  actuation_type: ["механічний", "пневматичний", "електронний", "безконтактний", "подвійний_змив", "однокнопковий"],
};

/**
 * Numeric attributes, §6.2: a bare number in `attr_value`, the unit in its own
 * column, normalised so that range facets work. Mixing centimetres and
 * millimetres makes a size filter useless, so the allowed unit is fixed per key.
 */
export const NUMERIC_ATTRIBUTES: Record<string, string> = {
  width: "мм",
  height: "мм",
  depth: "мм",
  flush_volume: "л",
  weight: "кг",
};

/** Service attribute forming the compatibility graph, §6.3. */
export const COMPATIBILITY_KEY = "compatible_with";

/** Every attribute key the gateway will accept. */
export const ATTRIBUTE_KEYS: readonly string[] = [
  ...Object.keys(CONTROLLED_VALUES),
  ...Object.keys(NUMERIC_ATTRIBUTES),
  COMPATIBILITY_KEY,
];

export const LIFECYCLE_VALUES = ["active", "discontinued", "replaced"] as const;
export const UNIT_VALUES = ["шт", "компл", "м", "упак"] as const;
export const MEDIA_TYPE_VALUES = ["photo", "scheme", "manual", "datasheet"] as const;
export const TRANSLATION_LOCALES = ["en", "ru"] as const;
export const TRANSLATION_FIELDS = ["name"] as const;

/**
 * Column names in the order the contract fixes them. Order is part of the
 * contract, not a convenience: a shifted column is a Level 1 rejection, because
 * a file whose columns have slid by one is silently plausible row by row.
 */
export const FILE_COLUMNS: Record<ImportKind, readonly string[]> = {
  products: [
    "article",
    "name_uk",
    "price_eur",
    "vat_included",
    "stock_kyiv",
    "stock_transit",
    "eta",
    "lifecycle",
    "replaced_by",
    "unit",
    "updated_at",
  ],
  categories: ["article", "category_path", "collection", "is_spare_part"],
  attributes: ["article", "attr_key", "attr_value", "unit"],
  media: ["article", "url", "sort_order", "type"],
  translations: ["article", "locale", "field", "value"],
  price_overrides: ["article", "price_eur", "valid_until", "rate_override", "comment"],
};

/** Category hierarchy is capped at three levels (contract §5). */
export const MAX_CATEGORY_DEPTH = 3;

/**
 * What makes a row unique within its file.
 *
 * Only `products` and `price_overrides` carry one row per article. The other
 * three are one-to-many by design — the vertical attribute model repeats an
 * article once per attribute, `media` once per file, `translations` once per
 * locale — so treating a repeated article as a duplicate there would reject
 * every well-formed file. These keys mirror the unique constraints in the
 * Prisma schema.
 */
export const ROW_IDENTITY: Record<ImportKind, readonly string[]> = {
  products: ["article"],
  categories: ["article"],
  attributes: ["article", "attr_key", "attr_value"],
  media: ["article", "url"],
  translations: ["article", "locale", "field"],
  price_overrides: ["article"],
};

// ── Thresholds ───────────────────────────────────────────────────────────────

/** Level 2: above this share of rejected rows the import stops regardless (§9). */
export const MAX_REJECTED_ROW_RATIO = 0.05;

/** Level 3 volume anomalies (§9). */
export const ANOMALY_THRESHOLDS = {
  positionCount: 0.2,
  averagePrice: 0.15,
  lostAvailability: 0.3,
  lifecycleChanged: 0.1,
  disappeared: 0.1,
} as const;

/** Price overrides (§8a.3): flag a line, then block the file. */
export const PRICE_OVERRIDE_THRESHOLDS = {
  /** A single line changing by more than this is flagged for re-confirmation. */
  line: 0.3,
  /** If more than this share of lines are flagged, the file is malformed. */
  file: 0.25,
} as const;
