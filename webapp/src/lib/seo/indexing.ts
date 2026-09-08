/**
 * Indexing policy (C4).
 *
 * The table in CLAUDE.md, "Інваріанти пошуку та URL", expressed as code rather
 * than as a wish. It exists because the reason this site is being built is that
 * the old one is not in Google's index: a catalogue with facets generates an
 * effectively unbounded number of URLs, and letting a crawler index all of them
 * spends the crawl budget on near-duplicates and buries the pages that matter.
 *
 * Two decisions the table makes, worth stating plainly:
 *
 *   - A *facet* page is indexable only when it is one value from the white list
 *     (`collection`, `color`). One collection is a page a person might search
 *     for ("Sigma 20"); a colour and a material and a mounting together is a
 *     query, not a page.
 *   - Pagination is indexable and self-canonical. Pointing page 2 at page 1
 *     — the once-common trick — hides everything past the first page from the
 *     crawler, which for a 4 000-position catalogue is most of it.
 *
 * The functions here are pure: they take the parsed URL state and return what
 * the meta tags must say. `scripts/check-indexing.ts` walks the running site
 * and compares the served HTML against them, so the policy cannot drift from
 * what is actually emitted.
 */

import {
  DEFAULT_STATE,
  catalogStateToParams,
  parseCatalogState,
  type CatalogState,
} from "@/lib/search/url-state";

/**
 * Facets a single value of which still describes a page rather than a query.
 * Anything outside this list makes the URL non-indexable on its own.
 */
export const INDEXABLE_FACETS = ["collection", "color"] as const;

export interface IndexingVerdict {
  index: boolean;
  follow: boolean;
  /** Path (with query string when it has one), relative to the origin. */
  canonicalPath: string;
  /** Which rule decided it — carried for the checker's error messages. */
  reason: string;
}

/**
 * How many facet values the URL selects, across every dimension.
 *
 * Counted as values rather than dimensions on purpose: `?color=white&color=black`
 * is two facet combinations by the table's wording, and it is also two — a
 * crawler reaching it has been handed a combination no one linked to.
 */
export function facetValueCount(state: CatalogState): number {
  return (
    (state.collection ? 1 : 0) +
    state.color.length +
    state.material.length +
    state.mounting.length +
    state.actuation.length +
    (state.spare ? 1 : 0)
  );
}

/** True when the single selected facet is one the white list allows. */
function theOneFacetIsAllowed(state: CatalogState): boolean {
  if (state.collection) return state.color.length === 0;
  return state.color.length === 1;
}

function hasSort(state: CatalogState): boolean {
  return state.sort !== DEFAULT_STATE.sort;
}

function hasRangeOrAvailability(state: CatalogState): boolean {
  return state.inStock || state.priceMin !== null || state.priceMax !== null;
}

/**
 * Self-canonical: the URL the state actually describes, normalised.
 *
 * Normalised matters — `catalogStateToParams` drops defaults and emits a fixed
 * order, so `?sort=relevance&page=1` and `?` and no query string at all all
 * canonicalise to the same address instead of being three pages to a crawler.
 */
function selfCanonical(basePath: string, state: CatalogState): string {
  const qs = catalogStateToParams(state).toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/**
 * Apply the policy to a catalogue-shaped URL — `/catalog` or `/category/<slug>`.
 *
 * `basePath` is the path without a query string, already carrying the locale
 * prefix. `isSearch` marks the URL as a search result page: the table names
 * `/search`, and on this site a query is carried as `?q=` on the catalogue, so
 * the rule is applied to the thing rather than to the spelling.
 */
export function indexingFor(
  basePath: string,
  state: CatalogState,
  { isSearch = false }: { isSearch?: boolean } = {}
): IndexingVerdict {
  // `follow` is true in every row of the table: a page may be unworthy of the
  // index and still be the only route to pages that are not.
  const follow = true;

  if (isSearch || state.q) {
    return { index: false, follow, canonicalPath: selfCanonical(basePath, state), reason: "search" };
  }

  // Sorting is the one row that sends the canonical elsewhere. A sort order is
  // a view of a result set, never a page in its own right, so every sort of a
  // category consolidates onto the category itself.
  if (hasSort(state)) {
    return { index: false, follow, canonicalPath: basePath, reason: "sort" };
  }

  if (hasRangeOrAvailability(state)) {
    return {
      index: false,
      follow,
      canonicalPath: selfCanonical(basePath, state),
      reason: "price-range-or-availability",
    };
  }

  const facets = facetValueCount(state);
  if (facets >= 2) {
    return {
      index: false,
      follow,
      canonicalPath: selfCanonical(basePath, state),
      reason: "two-or-more-facets",
    };
  }
  if (facets === 1 && !theOneFacetIsAllowed(state)) {
    return {
      index: false,
      follow,
      canonicalPath: selfCanonical(basePath, state),
      reason: "facet-not-on-white-list",
    };
  }

  // Bare, or one white-listed facet — indexable, and self-canonical so that
  // pagination keeps its own address.
  return {
    index: true,
    follow,
    canonicalPath: selfCanonical(basePath, state),
    reason: state.page > 1 ? "pagination" : facets === 1 ? "white-listed-facet" : "bare",
  };
}

/** The `robots` value Next's Metadata expects. */
export function robotsMeta(v: IndexingVerdict): { index: boolean; follow: boolean } {
  return { index: v.index, follow: v.follow };
}

/**
 * Whether a path may appear in a sitemap.
 *
 * A sitemap is a statement that these are the pages worth indexing, so listing
 * one the meta tags mark `noindex` contradicts the page itself. Both go through
 * `indexingFor`, so the two cannot disagree.
 *
 * The test is deliberately stricter than "is it indexable": the path must also
 * already *be* its own canonical form. That rejects a sorted or faceted URL,
 * and it also rejects a tracking parameter stuck on the end of a product link
 * — `catalogStateToParams` does not echo parameters it does not know, so any
 * such URL fails to equal its own canonical and is dropped rather than shipped.
 */
export function sitemapAllows(pathWithQuery: string): boolean {
  const [basePath, queryString = ""] = pathWithQuery.split("?");
  const state = parseCatalogState(new URLSearchParams(queryString));
  const v = indexingFor(basePath, state);
  return v.index && v.canonicalPath === pathWithQuery;
}
