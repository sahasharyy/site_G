/**
 * Catalogue state in the URL (B3).
 *
 * The old site lost the filters when the sort changed. These are the properties
 * that make that impossible here, checked without a browser because they are
 * properties of a pure function.
 */

import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  parseCatalogState,
  catalogStateToParams,
  catalogHref,
  withSort,
  withPage,
  pageOutOfRange,
  toggleFacet,
  clearFacets,
  activeFacetCount,
  toSearchQuery,
  DEFAULT_STATE,
} from "../src/lib/search";

const parse = (qs: string) => parseCatalogState(new URLSearchParams(qs));

describe("reading state from a URL", () => {
  test("an empty query string is the default state", () => {
    assert.deepEqual(parse(""), DEFAULT_STATE);
  });

  test("every parameter round-trips", () => {
    const qs = "q=sigma&cat=Змивні+клавіші&collection=Sigma&color=білий&color=хром&material=пластик&instock=1&pmin=50&pmax=300&sort=price_asc&page=3";
    const state = parse(qs);
    assert.equal(state.q, "sigma");
    assert.equal(state.cat, "Змивні клавіші");
    assert.equal(state.collection, "Sigma");
    assert.deepEqual(state.color, ["білий", "хром"]);
    assert.deepEqual(state.material, ["пластик"]);
    assert.equal(state.inStock, true);
    assert.equal(state.priceMin, 50);
    assert.equal(state.priceMax, 300);
    assert.equal(state.sort, "price_asc");
    assert.equal(state.page, 3);

    // …and back out again, to the same place.
    assert.deepEqual(parseCatalogState(catalogStateToParams(state)), state);
  });

  test("a URL a stranger mistyped still renders a page", () => {
    const state = parse("page=abc&sort=nonsense&pmin=lots");
    assert.equal(state.page, 1);
    assert.equal(state.sort, "relevance");
    assert.equal(state.priceMin, null);
  });

  test("repeated facet values are de-duplicated", () => {
    assert.deepEqual(parse("color=білий&color=білий&color=хром").color, ["білий", "хром"]);
  });

  test("defaults are left out of the URL, so one state is one address", () => {
    assert.equal(catalogHref(DEFAULT_STATE), "/catalog");
    assert.equal(catalogStateToParams(DEFAULT_STATE).toString(), "");
    assert.equal(catalogHref({ ...DEFAULT_STATE, page: 1, sort: "relevance" }), "/catalog");
  });
});

describe("changing the sort order", () => {
  const browsing = parse("cat=Клавіші&color=білий&material=пластик&page=4");

  test("keeps every filter", () => {
    const sorted = withSort(browsing, "price_desc");
    assert.deepEqual(sorted.color, ["білий"]);
    assert.deepEqual(sorted.material, ["пластик"]);
    assert.equal(sorted.cat, "Клавіші");
  });

  test("keeps the page — a change of view is not a change of result set", () => {
    assert.equal(withSort(browsing, "price_desc").page, 4);
  });

  test("differs from the original URL in exactly one parameter", () => {
    const before = catalogStateToParams(browsing);
    const after = catalogStateToParams(withSort(browsing, "name"));
    const changed: string[] = [];
    for (const key of new Set([...before.keys(), ...after.keys()])) {
      if (before.getAll(key).join("|") !== after.getAll(key).join("|")) changed.push(key);
    }
    assert.deepEqual(changed, ["sort"]);
  });
});

describe("changing a facet", () => {
  const browsing = parse("cat=Клавіші&color=білий&page=4");

  test("adds a value and returns to page one", () => {
    const next = toggleFacet(browsing, "color", "хром");
    assert.deepEqual(next.color, ["білий", "хром"]);
    assert.equal(next.page, 1, "page four of the previous result set means nothing");
  });

  test("toggling the same value again removes it", () => {
    assert.deepEqual(toggleFacet(browsing, "color", "білий").color, []);
  });

  test("clearing the facets keeps the category, the query and the sort", () => {
    const state = parse("q=sigma&cat=Клавіші&color=білий&material=метал&instock=1&sort=name&page=2");
    const cleared = clearFacets(state);
    assert.equal(cleared.cat, "Клавіші");
    assert.equal(cleared.q, "sigma");
    assert.equal(cleared.sort, "name");
    assert.deepEqual(cleared.color, []);
    assert.equal(cleared.inStock, false);
    assert.equal(activeFacetCount(cleared), 0);
  });

  test("the active count is what a Reset control shows", () => {
    assert.equal(activeFacetCount(parse("color=білий&color=хром&material=метал&instock=1")), 4);
    assert.equal(activeFacetCount(parse("pmin=10&pmax=20")), 1, "a range is one selection, not two");
  });
});

describe("paging", () => {
  test("keeps the filters and the sort", () => {
    const state = parse("color=білий&sort=price_asc");
    const p3 = withPage(state, 3);
    assert.deepEqual(p3.color, ["білий"]);
    assert.equal(p3.sort, "price_asc");
    assert.equal(p3.page, 3);
  });

  test("never goes below one", () => {
    assert.equal(withPage(DEFAULT_STATE, 0).page, 1);
    assert.equal(withPage(DEFAULT_STATE, -5).page, 1);
  });
});

describe("translating state into an index query", () => {
  test("empty selections are omitted rather than sent as empty arrays", () => {
    const q = toSearchQuery(DEFAULT_STATE);
    assert.equal(q.q, undefined);
    assert.equal(q.color, undefined);
    assert.equal(q.categoryPath, undefined);
    assert.equal(q.spareParts, false, "finished goods unless asked otherwise");
    assert.equal(q.groupVariants, true, "a listing shows one tile per product");
  });

  test("selections are passed through", () => {
    const q = toSearchQuery(parse("cat=Клавіші&color=білий&color=хром&pmin=50&sort=price_desc&page=2"), 12);
    assert.equal(q.categoryPath, "Клавіші");
    assert.deepEqual(q.color, ["білий", "хром"]);
    assert.equal(q.priceEurMin, 50);
    assert.equal(q.sort, "price_desc");
    assert.equal(q.page, 2);
    assert.equal(q.perPage, 12);
  });
});

describe("a page past the end (QA M5)", () => {
  test("is sent to the last page that exists", () => {
    assert.equal(pageOutOfRange(999, 21, 24), 1);
    assert.equal(pageOutOfRange(5, 60, 24), 3);
  });
  test("a real page, including the last one, stays", () => {
    assert.equal(pageOutOfRange(3, 60, 24), null);
    assert.equal(pageOutOfRange(1, 0, 24), null);
    assert.equal(pageOutOfRange(2, 48, 24), null);
  });
  test("with nothing found, back to page one", () => {
    assert.equal(pageOutOfRange(4, 0, 24), 1);
  });
});
