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

/**
 * Geberit series as customers type them in Cyrillic (QA M10).
 *
 * The feed names series in Latin — Sigma20, Duofix, AquaClean — and a buyer
 * in Ukraine as often types «сигма» or «дуофікс». Those found nothing: typo
 * tolerance bridges a letter or two, not an alphabet. Each Cyrillic spelling
 * here is a one-way synonym for the Latin name, so «сигма» searches as
 * "sigma" and nothing else changes.
 *
 * Curated, not transliterated: automatic transliteration turns ordinary words
 * into series names («мера», «дельта», «ван»). Add a series when it enters the
 * catalogue; the test in test/search-cases.test.ts covers the mechanism.
 */
export const SERIES_SPELLINGS: Record<string, string[]> = {
  geberit: ["геберіт", "геберит"],
  sigma: ["сигма", "сігма"],
  omega: ["омега"],
  duofix: ["дуофікс", "дуофикс"],
  kombifix: ["комбіфікс", "комбификс"],
  aquaclean: ["аквакліан", "акваклін", "акваклин"],
  tuma: ["тума"],
  mepla: ["мепла"],
  mapress: ["мапрес", "мапресс"],
  silent: ["сайлент", "сілент", "силент"],
  icon: ["айкон", "ікон", "икон"],
  monolith: ["моноліт", "монолит"],
  cleanline: ["клінлайн", "клинлайн"],
  pluvia: ["плувія", "плувия"],
  renova: ["ренова"],
  acanto: ["аканто"],
  smyle: ["смайл"],
  xeno: ["ксено"],
};

function seriesSynonyms(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [latin, spellings] of Object.entries(SERIES_SPELLINGS)) {
    for (const s of spellings) out[s] = [latin];
  }
  return out;
}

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

  synonyms: seriesSynonyms(),
};
