/**
 * The product page over HTTP (C2).
 *
 * On structured data: this validates the markup structurally — that both blocks
 * are valid JSON-LD, that Product carries the fields Google requires for a rich
 * result plus the `mpn` the roadmap makes obligatory, that the Offer prices in a
 * real currency with a schema.org availability, and that the BreadcrumbList
 * positions are sequential from one. It is not Google's live validator, which
 * this environment cannot reach; it is the set of checks that validator would
 * make, run offline.
 */

import { test, describe, before } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000";

/** Slugs are derived from articles, so they can be computed rather than looked up. */
const ACTIVE = "115-770-si-5-sigma20-klavisha-zmyvu-bilyi";
const REPLACED = "241-089-00-1-membrannyi-klapan-typu-240";
const SUCCESSOR_ARTICLE = "242.997.00.1";

async function get(path: string): Promise<{ status: number; html: string }> {
  const res = await fetch(`${BASE}${path}`);
  return { status: res.status, html: await res.text() };
}

const text = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

function jsonLd(html: string): Record<string, unknown>[] {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
}
const ofType = (html: string, type: string) => jsonLd(html).find((d) => d["@type"] === type);

before(async () => {
  try {
    await fetch(`${BASE}/`);
  } catch {
    throw new Error(`Nothing is listening on ${BASE}. Start the app: npm run build && npm run start`);
  }
});

describe("a product page", () => {
  test("returns the whole page to a plain request", async () => {
    const { status, html } = await get(`/uk/product/${ACTIVE}`);
    assert.equal(status, 200);
    const t = text(html);
    assert.match(t, /Артикул/);
    assert.match(t, /115\.770\.SI\.5/, "the article must be on the page, verbatim");
    assert.match(t, /₴/, "no hryvnia price");
    assert.match(t, /ПДВ 20 %/, "the VAT breakdown is missing");
    assert.match(t, /Ціна орієнтовна/, "the indicative-price notice is legally required here");
    assert.match(t, /Характеристики/, "no attribute table");
  });

  test("shows one of the three availability states", async () => {
    const { html } = await get(`/uk/product/${ACTIVE}`);
    const t = text(html);
    assert.ok(
      /В наявності|В дорозі|Під замовлення/.test(t),
      "the page must say whether the customer can have it"
    );
  });

  test("an unknown slug is a 404", async () => {
    assert.equal((await get("/uk/product/no-such-thing")).status, 404);
  });
});

describe("a discontinued position", () => {
  test("answers 200, not 404 — the visitor and the link are both worth keeping", async () => {
    const { status } = await get(`/uk/product/${REPLACED}`);
    assert.equal(status, 200);
  });

  test("says it is discontinued and links to the successor", async () => {
    const { html } = await get(`/uk/product/${REPLACED}`);
    assert.match(text(html), /знято з виробництва/);
    assert.match(text(html), new RegExp(SUCCESSOR_ARTICLE.replace(/\./g, "\\.")));
    assert.match(html, /href="\/uk\/product\/242-997-00-1[^"]*"/, "no link to the successor's page");
  });

  test("its structured data reports Discontinued", async () => {
    const product = ofType((await get(`/uk/product/${REPLACED}`)).html, "Product") as
      | { offers?: { availability?: string } }
      | undefined;
    assert.equal(product?.offers?.availability, "https://schema.org/Discontinued");
  });
});

describe("structured data", () => {
  test("Product carries what a rich result needs, and mpn", async () => {
    const p = ofType((await get(`/uk/product/${ACTIVE}`)).html, "Product") as Record<string, unknown> | undefined;
    assert.ok(p, "no Product block");
    assert.equal(p["@context"], "https://schema.org");
    assert.ok(typeof p.name === "string" && p.name.length > 0);
    assert.equal(p.sku, "115.770.SI.5");
    assert.equal(p.mpn, "115.770.SI.5", "mpn is what makes a Geberit article machine-readable");
    assert.deepEqual(p.brand, { "@type": "Brand", name: "Geberit" });
    assert.ok(Array.isArray(p.image) && (p.image as string[]).length > 0, "no images");
  });

  test("the Offer prices in a real currency with a real availability", async () => {
    const p = ofType((await get(`/uk/product/${ACTIVE}`)).html, "Product") as
      | { offers?: Record<string, unknown> }
      | undefined;
    const offer = p?.offers;
    assert.ok(offer, "no Offer");
    assert.equal(offer["@type"], "Offer");
    assert.equal(offer.priceCurrency, "UAH");
    assert.ok(Number(offer.price) > 0, `price should be a positive number, got ${offer.price}`);
    assert.match(String(offer.availability), /^https:\/\/schema\.org\/(InStock|BackOrder|PreOrder|OutOfStock|Discontinued)$/);
    assert.equal(offer.itemCondition, "https://schema.org/NewCondition");
    assert.match(String(offer.url), /^https?:\/\/[^/]+\/(uk|en|ru)\/product\//);
  });

  test("the breadcrumb is a well-formed list from one", async () => {
    const b = ofType((await get(`/uk/product/${ACTIVE}`)).html, "BreadcrumbList") as
      | { itemListElement?: { "@type": string; position: number; name: string; item: string }[] }
      | undefined;
    const items = b?.itemListElement;
    assert.ok(Array.isArray(items) && items.length >= 2, "a breadcrumb needs at least two steps");
    items!.forEach((item, i) => {
      assert.equal(item["@type"], "ListItem");
      assert.equal(item.position, i + 1, "positions must be sequential from 1");
      assert.ok(item.name && item.item);
    });
    assert.equal(items![items!.length - 1].name.length > 0, true);
  });

  test("every block is valid JSON — a malformed one is invisible to a crawler", async () => {
    for (const slug of [ACTIVE, REPLACED]) {
      const blocks = jsonLd((await get(`/uk/product/${slug}`)).html);
      assert.equal(blocks.length, 2, `${slug} should carry Product and BreadcrumbList`);
    }
  });
});

describe("the product page ships no JavaScript of its own", () => {
  const scripts = (h: string) =>
    [...h.matchAll(/src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i);

  test("no client chunk beyond the shared framework ones", async () => {
    const baseline = scripts((await get("/uk")).html);
    const product = scripts((await get(`/uk/product/${ACTIVE}`)).html);
    assert.deepEqual(product.filter((s) => !baseline.includes(s)), []);
  });
});
