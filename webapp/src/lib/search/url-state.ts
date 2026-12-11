/**
 * Catalogue state lives in the URL and nowhere else (B3).
 *
 * This is the file that answers the failure the project was started over: on
 * the old site, changing the sort order threw the filters away. It did that
 * because the filters lived in browser state and the sort control rebuilt the
 * page from scratch. Here there is exactly one place the state can be — the
 * query string — so "keep the filters" is not a feature anyone has to remember
 * to implement. A control that changes one thing produces a URL that differs in
 * that one parameter.
 *
 * Consequences worth stating: every state is linkable and shareable, the back
 * button works, and the server can render the result without a round trip to
 * the browser. `?sort=` combinations are kept out of the index by the meta
 * rules in C4 — cheap to crawl, impossible to lose.
 */

import type { SearchQuery, SortOrder } from "./query";

export const CATALOG_PATH = "/catalog";

const SORTS: SortOrder[] = ["relevance", "price_asc", "price_desc", "name"];

/** Multi-valued facets, and the query parameter each uses. */
export const FACET_PARAMS = {
  color: "color",
  material: "material",
  mounting: "mounting",
  actuation: "actuation",
} as const;
export type FacetName = keyof typeof FACET_PARAMS;

export interface CatalogState {
  q: string;
  /** Category path, e.g. `Змивні клавіші/Sigma`. */
  cat: string | null;
  collection: string | null;
  color: string[];
  material: string[];
  mounting: string[];
  actuation: string[];
  inStock: boolean;
  priceMin: number | null;
  priceMax: number | null;
  /** Spare parts instead of finished goods. */
  spare: boolean;
  sort: SortOrder;
  page: number;
}

export const DEFAULT_STATE: CatalogState = {
  q: "",
  cat: null,
  collection: null,
  color: [],
  material: [],
  mounting: [],
  actuation: [],
  inStock: false,
  priceMin: null,
  priceMax: null,
  spare: false,
  sort: "relevance",
  page: 1,
};

/** What Next hands a page: a value may be absent, single, or repeated. */
export type RawSearchParams = Record<string, string | string[] | undefined> | URLSearchParams;

function readAll(params: RawSearchParams, key: string): string[] {
  if (params instanceof URLSearchParams) return params.getAll(key);
  const v = params[key];
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

function readOne(params: RawSearchParams, key: string): string | null {
  const all = readAll(params, key);
  return all.length > 0 ? all[0] : null;
}

function readNumber(params: RawSearchParams, key: string): number | null {
  const raw = readOne(params, key);
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Repeated values, de-duplicated, blank entries dropped, order preserved. */
function readList(params: RawSearchParams, key: string): string[] {
  return Array.from(new Set(readAll(params, key).map((v) => v.trim()).filter(Boolean)));
}

/**
 * Read the state out of a URL.
 *
 * Unparseable values fall back to the default rather than throwing: a URL is
 * something a stranger can edit, and a mistyped `page=abc` should show page one,
 * not an error page.
 */
export function parseCatalogState(params: RawSearchParams): CatalogState {
  const sortRaw = readOne(params, "sort");
  const pageRaw = readNumber(params, "page");

  return {
    q: (readOne(params, "q") ?? "").trim(),
    cat: readOne(params, "cat"),
    collection: readOne(params, "collection"),
    color: readList(params, FACET_PARAMS.color),
    material: readList(params, FACET_PARAMS.material),
    mounting: readList(params, FACET_PARAMS.mounting),
    actuation: readList(params, FACET_PARAMS.actuation),
    inStock: readOne(params, "instock") === "1",
    priceMin: readNumber(params, "pmin"),
    priceMax: readNumber(params, "pmax"),
    spare: readOne(params, "spare") === "1",
    sort: SORTS.includes(sortRaw as SortOrder) ? (sortRaw as SortOrder) : "relevance",
    page: pageRaw !== null && pageRaw >= 1 ? Math.floor(pageRaw) : 1,
  };
}

/**
 * Write the state back out.
 *
 * Defaults are omitted and the order is fixed, so one state always produces one
 * URL. That matters beyond tidiness: C4 makes these canonical, and two spellings
 * of the same page would be two pages to a crawler.
 */
export function catalogStateToParams(state: CatalogState): URLSearchParams {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.cat) p.set("cat", state.cat);
  if (state.collection) p.set("collection", state.collection);
  for (const facet of Object.keys(FACET_PARAMS) as FacetName[]) {
    for (const value of state[facet]) p.append(FACET_PARAMS[facet], value);
  }
  if (state.inStock) p.set("instock", "1");
  if (state.priceMin !== null) p.set("pmin", String(state.priceMin));
  if (state.priceMax !== null) p.set("pmax", String(state.priceMax));
  if (state.spare) p.set("spare", "1");
  if (state.sort !== "relevance") p.set("sort", state.sort);
  if (state.page > 1) p.set("page", String(state.page));
  return p;
}

export function catalogHref(state: CatalogState, path: string = CATALOG_PATH): string {
  const qs = catalogStateToParams(state).toString();
  return qs ? `${path}?${qs}` : path;
}

/**
 * Change the sort order, keeping everything else — filters *and* the page.
 *
 * The page is deliberately kept. The brief asks for it in those words, and it
 * is the right behaviour: re-sorting is a change of view, not of result set,
 * and a customer four pages into a list has not asked to be sent back to the
 * start.
 */
export function withSort(state: CatalogState, sort: SortOrder): CatalogState {
  return { ...state, sort };
}

export function withPage(state: CatalogState, page: number): CatalogState {
  return { ...state, page: Math.max(1, Math.floor(page)) };
}

/**
 * The page to send a reader to when theirs is past the end — or null when it
 * is a real page.
 *
 * `?page=999` used to answer 200 with "nothing found", `index, follow` and a
 * canonical to itself: an empty page offered to crawlers, against "an empty
 * page is never served" (QA M5). A shared link to page 5 of a catalogue that
 * has since shrunk to 3 is better sent to page 3 than to nothing, so this
 * redirects rather than 404s; with no results at all, to page one, where the
 * empty-result alternatives are.
 */
export function pageOutOfRange(page: number, total: number, perPage: number): number | null {
  if (page <= 1) return null;
  const last = Math.max(1, Math.ceil(total / perPage));
  return page > last ? last : null;
}

/**
 * Add or remove one facet value.
 *
 * This *does* return to page one, unlike sorting: the result set itself has
 * changed, so page four of the old list means nothing.
 */
export function toggleFacet(state: CatalogState, facet: FacetName, value: string): CatalogState {
  const current = state[facet];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return { ...state, [facet]: next, page: 1 };
}

export function isFacetActive(state: CatalogState, facet: FacetName, value: string): boolean {
  return state[facet].includes(value);
}

/** Clear the facets, keeping the category, the query and the sort order. */
export function clearFacets(state: CatalogState): CatalogState {
  return {
    ...state,
    color: [],
    material: [],
    mounting: [],
    actuation: [],
    inStock: false,
    priceMin: null,
    priceMax: null,
    page: 1,
  };
}

/** How many facet selections are active — what a "Reset (N)" control shows. */
export function activeFacetCount(state: CatalogState): number {
  return (
    state.color.length +
    state.material.length +
    state.mounting.length +
    state.actuation.length +
    (state.inStock ? 1 : 0) +
    (state.priceMin !== null || state.priceMax !== null ? 1 : 0)
  );
}

/**
 * Translate the URL state into a search-index query.
 *
 * `overrides` exists for category pages, where the category lives in the path
 * rather than the query string: the page supplies it here, and the links it
 * builds never carry a `cat=` parameter. One category, one URL.
 */
export function toSearchQuery(
  state: CatalogState,
  perPage = 24,
  overrides: Partial<SearchQuery> = {}
): SearchQuery {
  return {
    q: state.q || undefined,
    categoryPath: state.cat ?? undefined,
    collection: state.collection ?? undefined,
    color: state.color.length ? state.color : undefined,
    material: state.material.length ? state.material : undefined,
    mountingType: state.mounting.length ? state.mounting : undefined,
    actuationType: state.actuation.length ? state.actuation : undefined,
    inStock: state.inStock || undefined,
    priceEurMin: state.priceMin ?? undefined,
    priceEurMax: state.priceMax ?? undefined,
    spareParts: state.spare,
    // Colour variants collapse on a listing; a search for a part number does
    // not, and searchProducts decides that for itself.
    groupVariants: true,
    sort: state.sort,
    page: state.page,
    perPage,
    ...overrides,
  };
}
