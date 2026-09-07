/**
 * The shape of a product in the search index (roadmap §8, B1).
 *
 * One document per **published** position. Unpublished, missing-from-feed and
 * draft positions are absent from the index entirely rather than filtered at
 * query time: the storefront should not be able to leak a position by
 * forgetting a filter.
 *
 * ── Why the price is in euro and not hryvnia ─────────────────────────────────
 * Hryvnia is a function of the EUR rate, which an admin changes by hand. If it
 * were indexed, every rate change would mean reindexing 4 000 documents, and
 * between the change and the reindex the search results would disagree with the
 * product page. The rate is a positive constant multiplier, so ordering by
 * euro and by hryvnia is identical; a hryvnia range filter is applied by
 * converting the two bounds at query time. Storing the euro price keeps one
 * source of truth for the rate.
 *
 * The indexed price is the **effective** one — an active override replaces the
 * catalogue price — because that is the number the customer sorts and filters
 * on.
 */

import type { Prisma } from "@/generated/prisma/client";
import { resolvePrice } from "../pricing";
import { NUMERIC_ATTRIBUTES } from "../import/dictionaries";
import { articleVariantGroup } from "./article";

/** Facet attributes that arrive as a controlled vocabulary; a position may hold several. */
export const FACET_KEYS = ["color", "material", "mounting_type", "actuation_type"] as const;
export type FacetKey = (typeof FACET_KEYS)[number];

/**
 * Numeric attributes, indexed as numbers so range facets work.
 *
 * Typed against ProductDocument rather than derived loosely from the
 * dictionary: adding a numeric attribute to the contract should fail to compile
 * here until the document gains a field for it, instead of silently indexing
 * nothing.
 */
export const RANGE_KEYS = ["width", "height", "depth", "flush_volume", "weight"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];

export interface ProductDocument {
  /** Meilisearch primary key — the product's surrogate id. */
  id: string;

  article: string;
  /** Dots, dashes and spaces stripped, upper case. What article search matches on. */
  articleNormalized: string;
  slug: string;

  // Three locales. en/ru fall back to the Ukrainian name so a partially
  // translated catalogue never produces a blank result row.
  name_uk: string;
  name_en: string;
  name_ru: string;

  categoryId: string | null;
  categoryPath: string | null;
  category_uk: string | null;

  collection: string | null;
  isSparePart: boolean;

  /**
   * Colour variants of one product share this key.
   *
   * Geberit distinguishes finishes in the tail of the article — `115.770.SI.5`
   * and `115.770.KJ.1` are the same plate in white/chrome and matt black. On a
   * listing they should occupy one tile, not five; on a search for the exact
   * article they must stay distinct. Grouping is therefore a query-time
   * decision (`distinct`), and this field is what it groups on.
   */
  variantGroup: string;

  /** Availability across all warehouses. */
  inStock: boolean;
  stockTotal: number;

  /** Effective price in EUR, VAT included, override applied. */
  priceEur: number;
  /** Catalogue price before any override — kept so "was/now" can be shown. */
  priceEurBase: number;
  hasPriceOverride: boolean;
  /**
   * The position's own EUR→UAH rate, when its override carries one.
   *
   * Indexed even though the global rate deliberately is not: this one belongs
   * to the position and changes with it, and without it a listing would price a
   * special-rate item at the global rate while its own page priced it correctly.
   */
  rateOverride: number | null;

  lifecycle: string;

  // Facets, flattened to top-level fields. Meilisearch filters on arrays
  // natively, so a position with two colours is filterable by either.
  color: string[];
  material: string[];
  mounting_type: string[];
  actuation_type: string[];

  // Numeric ranges. Absent rather than null when the position has no value:
  // a null would sort as a number in some clients.
  width?: number;
  height?: number;
  depth?: number;
  flush_volume?: number;
  weight?: number;
}

/** Everything a document needs, in one query shape. */
export const productDocumentInclude = {
  category: { select: { id: true, path: true, nameUk: true } },
  stock: { select: { qty: true } },
  attributes: { select: { key: true, value: true } },
  priceOverride: { select: { priceEur: true, validUntil: true, rateOverride: true } },
} as const;

export type ProductForIndex = Prisma.ProductGetPayload<{ include: typeof productDocumentInclude }> & {
  /** Translations for this product, fetched separately (they key on entityId). */
  translations?: { locale: string; field: string; value: string }[];
};

/**
 * Build one index document.
 *
 * `globalRate` is required even though the rate is not indexed: resolvePrice
 * needs it to decide which price applies, and passing a real one keeps this
 * function honest about the override chain.
 */
export function toProductDocument(p: ProductForIndex, globalRate: string, now: Date = new Date()): ProductDocument {
  const price = resolvePrice({
    priceEur: p.priceEur,
    override: p.priceOverride,
    globalRate,
    now,
  });

  const nameFor = (locale: "en" | "ru") =>
    p.translations?.find((t) => t.locale === locale && t.field === "name")?.value ?? p.nameUk;

  const valuesOf = (key: string) =>
    Array.from(new Set(p.attributes.filter((a) => a.key === key).map((a) => a.value)));

  const doc: ProductDocument = {
    id: p.id,
    article: p.article,
    articleNormalized: p.articleNormalized,
    slug: p.slug,

    name_uk: p.nameUk,
    name_en: nameFor("en"),
    name_ru: nameFor("ru"),

    categoryId: p.category?.id ?? null,
    categoryPath: p.category?.path ?? null,
    category_uk: p.category?.nameUk ?? null,

    collection: p.collection,
    isSparePart: p.isSparePart,
    variantGroup: articleVariantGroup(p.article),

    inStock: p.stock.reduce((a, s) => a + s.qty, 0) > 0,
    stockTotal: p.stock.reduce((a, s) => a + s.qty, 0),

    priceEur: Number(price.eur),
    priceEurBase: Number(p.priceEur),
    hasPriceOverride: price.priceSource === "override",
    rateOverride:
      price.rateSource === "override" && p.priceOverride?.rateOverride != null
        ? Number(p.priceOverride.rateOverride)
        : null,

    lifecycle: p.lifecycle,

    color: valuesOf("color"),
    material: valuesOf("material"),
    mounting_type: valuesOf("mounting_type"),
    actuation_type: valuesOf("actuation_type"),
  };

  for (const key of RANGE_KEYS) {
    const raw = p.attributes.find((a) => a.key === key)?.value;
    if (raw === undefined) continue;
    const n = Number(raw);
    if (Number.isFinite(n)) doc[key] = n;
  }
  // Guard: every numeric attribute the contract defines must have a home in the
  // document, or a range facet would silently never match.
  void (NUMERIC_ATTRIBUTES satisfies Record<RangeKey, string>);

  return doc;
}
