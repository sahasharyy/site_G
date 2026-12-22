/** Which hidden positions "publish all" touches, and when it refuses. */
import { test, describe, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import { planBulkPublish, publishHidden } from "../src/lib/admin/bulk-publish";

let db: TestDatabase;

before(async () => {
  db = await createTestDatabase("geberit_test_bulk_publish");
});

after(async () => {
  await db?.drop();
});

beforeEach(async () => {
  await db.prisma.product.deleteMany();
  await db.prisma.category.deleteMany();
  const category = await db.prisma.category.create({ data: { path: "c", slug: "c", nameUk: "Категорія", level: 1 } });
  const add = (article: string, nameUk: string, data: Record<string, unknown> = {}) =>
    db.prisma.product.create({
      data: {
        article, articleNormalized: article.replace(/\./g, ""), slug: article.replace(/\./g, "-"),
        nameUk, priceEur: "10.00", categoryId: category.id, ...data,
      },
    });
  await add("1.1", "Клавіша Sigma20");
  await add("1.2", "Клавіша Sigma30");
  await add("1.3", "Інсталяція Duofix");
  await add("2.1", "Sigma, вже опублікована", { isPublished: true });
  await add("3.1", "Sigma, зникла з прайсу", { missingInFeed: true });
  await add("3.2", "Sigma, зникла і без категорії", { missingInFeed: true, categoryId: null });
  await add("4.1", "Sigma без категорії", { categoryId: null });
});

const published = async () =>
  (await db.prisma.product.findMany({ where: { isPublished: true }, orderBy: { article: "asc" }, select: { article: true } }))
    .map((p) => p.article);

describe("publishing every hidden position", () => {
  test("leaves out what is missing from the feed or has no category, and says how many", async () => {
    assert.deepEqual(await planBulkPublish(db.prisma), { ready: 3, missing: 2, uncategorised: 1 });
    assert.equal(await publishHidden(db.prisma, "", 3), true);
    assert.deepEqual(await published(), ["1.1", "1.2", "1.3", "2.1"]);
    assert.deepEqual(await planBulkPublish(db.prisma), { ready: 0, missing: 2, uncategorised: 1 });
  });

  test("stays within the search", async () => {
    assert.deepEqual(await planBulkPublish(db.prisma, "sigma"), { ready: 2, missing: 2, uncategorised: 1 });
    assert.equal(await publishHidden(db.prisma, "sigma", 2), true);
    assert.deepEqual(await published(), ["1.1", "1.2", "2.1"]);
  });

  test("a search made only of separators is not a search for everything", async () => {
    assert.equal((await planBulkPublish(db.prisma, "-")).ready, 0);
    assert.equal(await publishHidden(db.prisma, "-", 3), false);
    assert.deepEqual(await published(), ["2.1"]);
  });

  test("publishes nothing at all when the number is no longer the confirmed one", async () => {
    for (const stale of [2, 4]) assert.equal(await publishHidden(db.prisma, "", stale), false);
    assert.deepEqual(await published(), ["2.1"]);
  });
});
