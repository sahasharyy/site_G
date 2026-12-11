/**
 * The indexing policy table of CLAUDE.md, row by row, as a pure function.
 *
 * Until now only the live checker (scripts/check-indexing.ts) covered it — and
 * its pagination rows ran against pages that did not exist: a six-item
 * category has no page 2, and the checker was reading the meta tags of an
 * empty page (QA M5). Out-of-range pages now redirect, so those rows cannot
 * be read live from the test catalogue; here they do not depend on it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { indexingFor, robotsMeta } from "../src/lib/seo/indexing";
import { parseCatalogState } from "../src/lib/search";

const CAT = "/uk/category/zmyvni-klavishi";

function verdict(query: string) {
  const params: Record<string, string | string[]> = {};
  for (const [k, v] of new URLSearchParams(query)) {
    const prev = params[k];
    params[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  const v = indexingFor(CAT, parseCatalogState(params));
  return { ...robotsMeta(v), canonical: decodeURIComponent(v.canonicalPath) };
}

const rows: [string, boolean, string, string][] = [
  ["", true, CAT, "category, no parameters"],
  ["collection=Sigma", true, `${CAT}?collection=Sigma`, "one white-listed facet"],
  ["color=хром", true, `${CAT}?color=хром`, "one white-listed facet"],
  ["collection=Sigma&color=хром", false, `${CAT}?collection=Sigma&color=хром`, "two facets"],
  ["color=хром&color=білий", false, `${CAT}?color=хром&color=білий`, "two values are two combinations"],
  ["material=Пластик", false, `${CAT}?material=Пластик`, "facet off the white list"],
  ["sort=price_asc", false, CAT, "any sort → canonical on the category"],
  ["collection=Sigma&sort=price_desc", false, CAT, "sort wins over a facet"],
  ["page=2&sort=price_asc", false, CAT, "sort wins over pagination"],
  ["page=2", true, `${CAT}?page=2`, "pagination is self-canonical"],
  ["collection=Sigma&page=3", true, `${CAT}?collection=Sigma&page=3`, "a white-listed facet paginates"],
  ["pmin=100", false, `${CAT}?pmin=100`, "price range"],
  ["instock=1", false, `${CAT}?instock=1`, "availability"],
  ["q=115770", false, `${CAT}?q=115770`, "a query is a search"],
  ["sort=relevance", true, CAT, "the default sort spelled out"],
  ["page=1", true, CAT, "page 1 spelled out"],
];

for (const [query, index, canonical, rule] of rows) {
  test(`${rule}: ?${query}`, () => {
    const v = verdict(query);
    assert.equal(v.index, index, "index");
    assert.equal(v.follow, true, "follow is true in every row");
    assert.equal(v.canonical, canonical, "canonical");
  });
}
