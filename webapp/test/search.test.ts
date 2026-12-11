/**
 * Search index and synchronisation (B1).
 *
 * Runs against a real PostgreSQL database and a real Meilisearch instance. The
 * behaviour under test — that a document exists exactly when a position is
 * published, and that a full reindex never leaves the storefront without
 * results — cannot be demonstrated against a mock.
 *
 *   DATABASE_URL=… MEILI_HOST=… npm test
 */

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { PrismaClient } from "../src/generated/prisma/client";
import { createTestDatabase, truncateAll, type TestDatabase } from "./helpers/test-db";
import { validateImport, applyImport } from "../src/lib/import";
import {
  makeSearchClient,
  reindexAll,
  indexProducts,
  removeProducts,
  indexedCount,
  type IndexNames,
  type ProductDocument,
} from "../src/lib/search";
import { setEurRate } from "../src/lib/settings";
import type { Meilisearch } from "meilisearch";

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name));

const meiliHost = process.env.MEILI_HOST;
if (!meiliHost) throw new Error("MEILI_HOST is not set — these tests need a running Meilisearch.");

/** Its own index pair, so a test run cannot disturb a development index. */
const NAMES: IndexNames = { live: "test_products", staging: "test_products_staging" };

let db: TestDatabase;
let prisma: PrismaClient;
let search: Meilisearch;

before(async () => {
  db = await createTestDatabase("geberit_test_search");
  prisma = db.prisma;
  search = makeSearchClient(meiliHost, process.env.MEILI_API_KEY);
});

after(async () => {
  await search.index(NAMES.live).delete().waitTask().catch(() => {});
  await search.index(NAMES.staging).delete().waitTask().catch(() => {});
  await db?.drop();
});

beforeEach(async () => {
  await truncateAll(prisma);
  await setEurRate(prisma, "45.00", "test");
  await search.index(NAMES.live).delete().waitTask().catch(() => {});
  await search.index(NAMES.staging).delete().waitTask().catch(() => {});
});

/** Import the 25-position feed and publish `publish` of them. */
async function loadCatalogue(publish: number) {
  await applyImport(prisma, validateImport("products", fixture("products_valid.csv")), {
    fileName: "products_valid.csv",
    confirmedBy: "test",
  });
  const known = (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article);
  await applyImport(
    prisma,
    validateImport("attributes", fixture("attributes_valid.csv"), { knownArticles: known }),
    { fileName: "attributes_valid.csv", confirmedBy: "test" }
  );
  const ids = (await prisma.product.findMany({ orderBy: { article: "asc" }, select: { id: true } })).map(
    (p) => p.id
  );
  await prisma.product.updateMany({ where: { id: { in: ids.slice(0, publish) } }, data: { isPublished: true } });
  return ids;
}

async function docFor(article: string): Promise<ProductDocument | undefined> {
  const r = await search.index<ProductDocument>(NAMES.live).search("", {
    filter: `article = "${article}"`,
    limit: 1,
  });
  return r.hits[0];
}

// ─────────────────────────────────────────────────────────────────────────────

describe("a full reindex", () => {
  test("indexes exactly the published positions", async () => {
    await loadCatalogue(20);
    const result = await reindexAll(prisma, search, new Date(), NAMES);

    assert.equal(result.indexed, 20);
    assert.equal(await indexedCount(search, NAMES), 20);
    assert.equal(await prisma.product.count(), 25, "the catalogue itself is larger");
    assert.equal(
      await indexedCount(search, NAMES),
      await prisma.product.count({ where: { isPublished: true } }),
      "document count must equal published position count — the contract of scripts/reindex.ts"
    );
  });

  test("an unpublished position has no document at all", async () => {
    const ids = await loadCatalogue(20);
    await reindexAll(prisma, search, new Date(), NAMES);

    const hidden = await prisma.product.findFirstOrThrow({ where: { isPublished: false } });
    assert.equal(await docFor(hidden.article), undefined, "it must not be one forgotten filter from visible");
    void ids;
  });

  test("it leaves the staging index empty between runs", async () => {
    await loadCatalogue(20);
    await reindexAll(prisma, search, new Date(), NAMES);
    const staging = await search.index(NAMES.staging).getStats();
    assert.equal(staging.numberOfDocuments, 0);
  });

  test("running it twice is stable, not cumulative", async () => {
    await loadCatalogue(20);
    await reindexAll(prisma, search, new Date(), NAMES);
    await reindexAll(prisma, search, new Date(), NAMES);
    assert.equal(await indexedCount(search, NAMES), 20);
  });
});

describe("the document", () => {
  test("carries the article in both written forms", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    const doc = await docFor("115.770.SI.5");
    assert.ok(doc);
    assert.equal(doc.article, "115.770.SI.5");
    assert.equal(doc.articleNormalized, "115770SI5");
  });

  test("carries three locales, falling back to Ukrainian", async () => {
    await loadCatalogue(25);
    const p = await prisma.product.findUniqueOrThrow({ where: { article: "115.770.SI.5" } });
    await prisma.translation.create({
      data: { entityType: "PRODUCT", entityId: p.id, locale: "en", field: "name", value: "Sigma20 flush plate" },
    });
    await reindexAll(prisma, search, new Date(), NAMES);

    const doc = await docFor("115.770.SI.5");
    assert.equal(doc!.name_en, "Sigma20 flush plate");
    assert.equal(doc!.name_uk, p.nameUk);
    assert.equal(doc!.name_ru, p.nameUk, "a missing translation falls back, never to empty");
  });

  test("carries availability, facets and the spare-part split", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);

    const duofix = await docFor("111.300.00.5");
    assert.equal(duofix!.inStock, true);
    assert.equal(duofix!.stockTotal, 52); // 12 in Kyiv + 40 in transit
    assert.equal(duofix!.height, 1120);
    assert.equal(duofix!.weight, 12.4);

    const sigma = await docFor("115.770.SI.5");
    assert.equal(sigma!.inStock, false, "0 in Kyiv and 0 in transit");
    assert.deepEqual(sigma!.color, ["білий"]);
    assert.deepEqual(sigma!.material, ["пластик"]);
    assert.equal(sigma!.isSparePart, false);
  });

  test("indexes the effective price, with an active override applied", async () => {
    await loadCatalogue(25);
    await prisma.priceOverride.create({
      data: { article: "115.770.SI.5", priceEur: "128.00", createdBy: "manager" },
    });
    await reindexAll(prisma, search, new Date(), NAMES);

    const doc = await docFor("115.770.SI.5");
    assert.equal(doc!.priceEur, 128, "the customer sorts and filters on the price they are shown");
    assert.equal(doc!.priceEurBase, 142);
    assert.equal(doc!.hasPriceOverride, true);
  });

  test("the price is in euro, so a rate change needs no reindex", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    const before = await docFor("115.770.SI.5");

    await setEurRate(prisma, "60.00", "admin");
    const after = await docFor("115.770.SI.5");
    assert.deepEqual(after, before, "nothing in the index depends on the exchange rate");
  });
});

describe("incremental update after a manual edit", () => {
  test("an edited position is refreshed without touching the rest", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);

    const p = await prisma.product.findUniqueOrThrow({ where: { article: "115.770.SI.5" } });
    await prisma.product.update({ where: { id: p.id }, data: { collection: "Sigma-edited" } });

    const result = await indexProducts(prisma, search, [p.id], new Date(), NAMES);
    assert.equal(result.indexed, 1);
    assert.equal(result.removed, 0);
    assert.equal((await docFor("115.770.SI.5"))!.collection, "Sigma-edited");
    assert.equal(await indexedCount(search, NAMES), 25, "no other document was disturbed");
  });

  test("unpublishing removes the document", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    assert.equal(await indexedCount(search, NAMES), 25);

    const p = await prisma.product.findUniqueOrThrow({ where: { article: "115.770.SI.5" } });
    await prisma.product.update({ where: { id: p.id }, data: { isPublished: false } });

    const result = await indexProducts(prisma, search, [p.id], new Date(), NAMES);
    assert.equal(result.indexed, 0);
    assert.equal(result.removed, 1);
    assert.equal(await docFor("115.770.SI.5"), undefined);
    assert.equal(await indexedCount(search, NAMES), 24);
  });

  test("removeProducts deletes outright", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    const p = await prisma.product.findUniqueOrThrow({ where: { article: "241.089.00.1" } });
    await removeProducts(search, [p.id], NAMES);
    assert.equal(await docFor("241.089.00.1"), undefined);
    assert.equal(await indexedCount(search, NAMES), 24);
  });
});

describe("the index is searchable on the things that matter", () => {
  test("a normalised article finds its position", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    const r = await search.index<ProductDocument>(NAMES.live).search("115770SI5", { limit: 5 });
    assert.ok(r.hits.length >= 1);
    assert.equal(r.hits[0].article, "115.770.SI.5");
  });

  test("facets are filterable and countable", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    const r = await search.index<ProductDocument>(NAMES.live).search("", {
      filter: 'material = "пластик"',
      facets: ["material", "color", "isSparePart"],
      limit: 50,
    });
    assert.ok(r.hits.length >= 1);
    assert.ok(r.facetDistribution?.material, "the sidebar needs facet counts from the index");
    assert.ok(r.hits.every((h) => h.material.includes("пластик")));
  });

  test("a price range filter works on the euro figure", async () => {
    await loadCatalogue(25);
    await reindexAll(prisma, search, new Date(), NAMES);
    const r = await search.index<ProductDocument>(NAMES.live).search("", {
      filter: "priceEur >= 100 AND priceEur <= 200",
      limit: 50,
    });
    assert.ok(r.hits.length >= 1);
    assert.ok(r.hits.every((h) => h.priceEur >= 100 && h.priceEur <= 200));
  });
});
