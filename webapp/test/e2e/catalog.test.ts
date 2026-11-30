/**
 * The catalogue, over HTTP (B3).
 *
 * Needs a built server already running — `npm run build && npm run start` —
 * because what is under test is the HTML that reaches a browser, and the point
 * of the exercise is that it arrives complete. Run with:
 *
 *   npm run test:e2e
 *
 * It refuses rather than skips when nothing is listening: a silent skip would
 * turn the one check that proves server rendering into a no-op.
 */

import { test, describe, before } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

async function html(path: string): Promise<string> {
  const res = await fetch(`${BASE}${path}`, { headers: { "user-agent": "geberit-e2e" } });
  assert.equal(res.status, 200, `${path} returned ${res.status}`);
  return res.text();
}

/** Strip tags, so assertions are about what a reader (or a crawler) sees. */
const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

/**
 * How many facets the page reports as active.
 *
 * The count is read with a whitespace-tolerant pattern because React renders
 * `Скинути ({n})` as three separate text nodes, so the served markup contains
 * "Скинути ( 2 )" once the tags are stripped.
 */
function activeFacets(h: string): number | null {
  const m = text(h).match(/Скинути\s*\(\s*(\d+)\s*\)/);
  return m ? Number(m[1]) : null;
}

/** The result count the page shows. */
function found(h: string): number | null {
  const m = text(h).match(/Знайдено\s*:\s*(\d+)/);
  return m ? Number(m[1]) : null;
}

/** Articles in the order they were rendered. */
function articles(h: string): string[] {
  return [...text(h).matchAll(/\b(\d{3}\.\d{3}\.[A-Z0-9]{2}\.\d)\b/g)].map((m) => m[1]);
}

before(async () => {
  try {
    await fetch(`${BASE}/`);
  } catch {
    throw new Error(
      `Nothing is listening on ${BASE}. Start the app first: npm run build && npm run start`
    );
  }
});

describe("the catalogue renders on the server", () => {
  test("a plain request returns products in the HTML, not an empty shell", async () => {
    const h = await html("/uk/catalog");
    const t = text(h);
    assert.ok(/Geberit/.test(t), "no product names in the markup");
    assert.ok(/Знайдено\s*:\s*\d+/.test(t), "no result count");
    assert.match(t, /₴/, "prices should be rendered as hryvnia");
    // A crawler sees the goods without running a line of JavaScript.
    assert.ok(h.includes("115."), "no articles in the markup");
  });

  test("facet links are real hrefs carrying the whole state", async () => {
    const h = await html("/uk/catalog?cat=%D0%A2%D0%BE%D0%B2%D0%B0%D1%80%D0%B8");
    assert.ok(/href="\/uk\/catalog\?[^"]*cat=/.test(h), "facet links must carry the category");
  });
});

describe("changing the sort keeps the filters — the failure this project exists to fix", () => {
  const withFacets = "/uk/catalog?color=%D0%B1%D1%96%D0%BB%D0%B8%D0%B9&material=%D0%BF%D0%BB%D0%B0%D1%81%D1%82%D0%B8%D0%BA";

  test("two facets applied are reflected in the page", async () => {
    const h = await html(withFacets);
    assert.equal(activeFacets(h), 2, "both facets should register as active");
  });

  test("the sort links keep both facets", async () => {
    const h = await html(withFacets);
    const sortLinks = [...h.matchAll(/href="(\/uk\/catalog\?[^"]*sort=[^"]*)"/g)].map((m) => m[1]);
    assert.ok(sortLinks.length >= 3, `expected sort links, found ${sortLinks.length}`);
    for (const href of sortLinks) {
      assert.ok(href.includes("color="), `sort link dropped the colour facet: ${href}`);
      assert.ok(href.includes("material="), `sort link dropped the material facet: ${href}`);
    }
  });

  test("following a sort link keeps the facets on the next page too", async () => {
    const h = await html(withFacets);
    const href = [...h.matchAll(/href="(\/uk\/catalog\?[^"]*sort=price_asc[^"]*)"/g)][0]?.[1];
    assert.ok(href, "no price-ascending sort link");
    const sorted = await html(href.replace(/&amp;/g, "&"));
    assert.equal(activeFacets(sorted), 2, "the facets did not survive the sort change");
  });

  test("the URL reproduces the state on reload", async () => {
    const url = `${withFacets}&sort=price_desc`;
    const first = await html(url);
    const second = await html(url);

    // Compared on what the state actually is, not byte-for-byte: the markup
    // carries build-specific chunk names that say nothing about the page.
    assert.equal(activeFacets(first), 2);
    assert.equal(activeFacets(second), activeFacets(first));
    assert.equal(found(second), found(first));
    assert.deepEqual(articles(second), articles(first), "the same URL must list the same products");
  });
});

describe("paging keeps the state", () => {
  test("page links carry the filters and the sort", async () => {
    const h = await html("/uk/catalog?sort=price_asc");
    const pageLinks = [...h.matchAll(/href="(\/uk\/catalog\?[^"]*page=\d+[^"]*)"/g)].map((m) => m[1]);
    for (const href of pageLinks) {
      assert.ok(href.includes("sort=price_asc"), `page link dropped the sort order: ${href}`);
    }
  });
});

describe("the catalogue ships no JavaScript of its own", () => {
  /** Script URLs the page asks the browser to load. */
  const scripts = (h: string) =>
    [...h.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i);

  test("it loads no page chunk beyond the shared framework ones", async () => {
    // The home page renders no interactive component at all, so whatever it
    // loads is the framework baseline. The catalogue — facets, sorting,
    // pagination, the lot — must not add to it, because every one of those
    // controls is a link.
    const baseline = scripts(await html("/uk"));
    const catalogue = scripts(await html("/uk/catalog"));
    const extra = catalogue.filter((s) => !baseline.includes(s));
    assert.deepEqual(extra, [], `the catalogue pulled its own client chunks: ${extra.join(", ")}`);
  });

  test("a category page is the same", async () => {
    const baseline = scripts(await html("/uk"));
    const category = scripts(await html("/uk/catalog?cat=x"));
    assert.deepEqual(category.filter((s) => !baseline.includes(s)), []);
  });
});

describe("no client-side filtering", () => {
  test("the catalogue ships no filter state to the browser", async () => {
    const h = await html("/uk/catalog");
    // The whole catalogue must not be embedded in the payload. 28 positions is
    // small; 4 000 would be the failure. Guard the shape, not the size: the
    // page should not contain a serialised product array.
    assert.ok(!/"products":\[/.test(h), "a product array was serialised into the page");
    assert.ok(!/CatalogProvider/.test(h), "a catalogue context leaked into the client bundle");
  });
});

describe("the category menu promises what the category page lists (QA H3)", () => {
  test("every category's count equals the number its page finds", async () => {
    const menu = await html("/uk/catalog");
    const entries = [...menu.matchAll(/href="\/uk\/category\/([^"]+)">[^<]*(?:<!-- -->)?\s*<span[^>]*>(\d+)<\/span>/g)].map(
      (m) => ({ slug: m[1], count: Number(m[2]) })
    );
    assert.ok(entries.length >= 20, `expected the whole tree in the menu, got ${entries.length}`);
    const wrong: string[] = [];
    for (const { slug, count } of entries) {
      const page = await html(`/uk/category/${slug}`);
      const listed = found(page) ?? 0;
      if (listed !== count) wrong.push(`${slug}: menu says ${count}, page finds ${listed}`);
    }
    assert.deepEqual(wrong, []);
  });

  test("the spare-parts category lists spare parts, and goods pages still do not", async () => {
    const parts = await html("/uk/category/zapchastyny");
    assert.ok((found(parts) ?? 0) > 0, "the spare-parts category listed nothing");
    assert.ok(articles(parts).includes("242.997.00.1"), "a known spare part is missing");
    const goods = await html("/uk/catalog");
    assert.ok(!articles(goods).includes("242.997.00.1"), "a spare part leaked into the goods listing");
  });
});

describe("a page past the end is never an empty page (QA M5)", () => {
  test("is redirected to the last page, the filters kept", async () => {
    const res = await fetch(`${BASE}/uk/catalog?page=999&sort=price_asc`, { redirect: "manual" });
    assert.ok([303, 307, 308].includes(res.status), `expected a redirect, got ${res.status}`);
    const to = new URL(res.headers.get("location")!, BASE);
    assert.equal(to.pathname, "/uk/catalog");
    assert.equal(to.searchParams.get("sort"), "price_asc", "the sort was dropped");
    assert.equal(to.searchParams.get("page"), null, "a one-page result has no page parameter");
  });
  test("a category too", async () => {
    const res = await fetch(`${BASE}/uk/category/zmyvni-klavishi?page=50`, { redirect: "manual" });
    assert.ok([303, 307, 308].includes(res.status));
    assert.equal(new URL(res.headers.get("location")!, BASE).pathname, "/uk/category/zmyvni-klavishi");
  });
});
