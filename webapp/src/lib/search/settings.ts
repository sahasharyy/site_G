/**
 * Index configuration.
 *
 * Attribute order in `searchableAttributes` is a ranking signal in Meilisearch:
 * a match earlier in the list outranks a match later in it. The normalised
 * article leads, because "find this exact part" is the query this site exists
 * to answer.
 *
 * Ranking rules are the Meilisearch defaults, written out rather than left
 * implicit so that B2's tuning is a visible diff against a known baseline.
 * Exact-article-first ranking and typo tolerance belong to B2.
 */

import type { Settings } from "meilisearch";
import { FACET_KEYS, RANGE_KEYS } from "./documents";

export const PRODUCT_INDEX_SETTINGS: Settings = {
  searchableAttributes: [
    "articleNormalized",
    "article",
    "name_uk",
    "name_en",
    "name_ru",
    "collection",
    "category_uk",
  ],

  filterableAttributes: [
    // Both article forms are filterable, not just searchable: exact-article
    // lookup is a first-class operation here — B2's "exact match ranks first"
    // rule needs it, and so does fetching one document by article.
    "article",
    "articleNormalized",
    "categoryId",
    "categoryPath",
    "collection",
    "isSparePart",
    "variantGroup",
    "inStock",
    "lifecycle",
    "priceEur",
    "hasPriceOverride",
    ...FACET_KEYS,
    ...RANGE_KEYS,
  ],

  sortableAttributes: ["priceEur", "name_uk", "article"],

  /**
   * Typo tolerance is for names, never for articles.
   *
   * `115.770.SI.5` and `115.770.SI.6` may be different products; letting one
   * typo bridge them would hand a customer the wrong part with full confidence.
   * Names are the opposite case — "Sigam20" should still find Sigma20 — so the
   * tolerance stays on everywhere else.
   */
  typoTolerance: {
    enabled: true,
    disableOnAttributes: ["article", "articleNormalized"],
    minWordSizeForTypos: { oneTypo: 4, twoTypos: 8 },
  },

  rankingRules: ["words", "typo", "proximity", "attribute", "sort", "exactness"],

  // Facet counts drive the sidebar; the default cap of 100 values is too low
  // for a collection list that grows with the catalogue.
  faceting: { maxValuesPerFacet: 200 },

  pagination: { maxTotalHits: 2000 },
};
