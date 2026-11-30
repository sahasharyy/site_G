/**
 * Search index (roadmap §7.1, B1).
 *
 * The index is a projection of the database, never a second source of truth:
 * everything in it is rebuilt from PostgreSQL, and a document exists only for a
 * position that is published.
 */

export { searchClient, makeSearchClient, PRODUCTS_INDEX, PRODUCTS_INDEX_STAGING } from "./client";
export { PRODUCT_INDEX_SETTINGS } from "./settings";
export { toProductDocument, productDocumentInclude, FACET_KEYS, RANGE_KEYS } from "./documents";
export type { ProductDocument, ProductForIndex, FacetKey, RangeKey } from "./documents";
export { searchProducts, findByArticle } from "./query";
export type { SearchQuery, SearchOutcome, SortOrder, Fallback } from "./query";
export {
  normalizeArticleQuery,
  looksLikeArticle,
  isPureArticleQuery,
  extractArticleToken,
  articleVariantGroup,
} from "./article";
export {
  parseCatalogState,
  catalogStateToParams,
  catalogHref,
  withSort,
  withPage,
  toggleFacet,
  isFacetActive,
  clearFacets,
  activeFacetCount,
  toSearchQuery,
  DEFAULT_STATE,
  FACET_PARAMS,
  CATALOG_PATH,
  pageOutOfRange,
} from "./url-state";
export type { CatalogState, FacetName, RawSearchParams } from "./url-state";
export { reindexAll, indexProducts, removeProducts, indexedCount } from "./sync";
export type { SyncResult, IndexNames } from "./sync";
