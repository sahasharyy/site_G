/**
 * The product feed against the product page, on one database of its own. The
 * platforms compare the two and disapprove a product when they differ.
 */
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";

let db: TestDatabase;
// The app's own client reads DATABASE_URL at its first query, so it is pointed
// at the test database before the modules that use it are loaded.
let feedItems: typeof import("../src/lib/marketing/feed").feedItems;
let productBySlug: typeof import("../src/lib/product-page").productBySlug;

const ETA = new Date("2030-05-01");

before(async () => {
  db = await createTestDatabase("geberit_test_marketing_feed");
  process.env.DATABASE_URL = db.url;
  process.env.SITE_URL = "https://shop.example";
  ({ feedItems } = await import("../src/lib/marketing/feed"));
  ({ productBySlug } = await import("../src/lib/product-page"));

  await db.prisma.setting.create({ data: { key: "eur_rate", value: "45.17" } });
  const add = (article: string, data: Record<string, unknown> = {}, photos = ["https://cdn.example/p.webp"]) =>
    db.prisma.product.create({
      data: {
        article, articleNormalized: article.replace(/\./g, ""), slug: article.replace(/\./g, "-").toLowerCase(),
        nameUk: `Товар ${article}`, priceEur: "142.35", isPublished: true, ...data,
        media: { create: photos.map((url, i) => ({ url, sortOrder: i + 1, type: "PHOTO" as const })) },
      },
    });
  const plain = await add("1.1", { stock: { create: { warehouse: "KYIV", qty: 3 } } });
  await add("1.2", { stock: { create: { warehouse: "TRANSIT", qty: 5, eta: ETA } } });
  await add("1.3", { priceOverride: { create: { priceEur: "99.99", rateOverride: "50", createdBy: "test" } } });
  await add("2.1", { isPublished: false });
  await add("2.2", { lifecycle: "DISCONTINUED" });
  await add("2.3", {}, []);
  await add("2.4", {}, ["javascript:alert(1)"]);
  await db.prisma.translation.create({ data: { entityType: "PRODUCT", entityId: plain.id, locale: "en", field: "name", value: "Product 1.1" } });
});

after(async () => {
  await (await import("../src/lib/db")).prisma.$disconnect();
  await db?.drop();
});

describe("the feed and the product page agree", () => {
  test("on the price — overrides and their own rate included — and on stock", async () => {
    const { items } = await feedItems("uk");
    assert.equal(items.length, 3);
    for (const item of items) {
      const page = await productBySlug(new URL(item.link).pathname.split("/").pop()!, "uk");
      assert.ok(page, item.link);
      assert.equal(item.uah, page.price.uah, item.article);
      assert.deepEqual(item.availability, page.availability, item.article);
    }
    assert.equal(items.find((i) => i.article === "1.3")?.uah, "4999.50");
  });

  test("only positions fit to advertise: published, in production, with a usable photograph", async () => {
    const { items, skipped } = await feedItems("uk");
    assert.deepEqual(items.map((i) => i.article), ["1.1", "1.2", "1.3"]);
    assert.equal(skipped, 2, "the two without a usable photograph");
  });

  test("a language holds only positions named in it, linked to its own pages", async () => {
    const { items } = await feedItems("en");
    assert.deepEqual(items.map((i) => [i.article, i.title, i.link]), [["1.1", "Product 1.1", "https://shop.example/en/product/1-1"]]);
  });
});
