/**
 * Import write, snapshot and rollback (contract §2, §9, §10).
 *
 * This suite talks to a real PostgreSQL database — the semantics under test are
 * transactional and referential, and a mocked client would prove nothing about
 * either. It works inside a schema of its own so it can truncate freely without
 * touching whatever is in `public`.
 *
 *   DATABASE_URL=postgresql://… npm test
 */

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  validateImport,
  applyImport,
  applyPriceOverrides,
  listActiveOverrides,
  restoreSnapshot,
  ImportApplyError,
} from "../src/lib/import";
import { resolvePrice } from "../src/lib/pricing";
import { getEurRate, setEurRate, SettingMissingError } from "../src/lib/settings";
import type { CatalogueBaseline } from "../src/lib/import";

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name));

const TEST_SCHEMA = "import_apply_test";
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) {
  throw new Error(
    "DATABASE_URL is not set. These tests exercise transactional writes and need a real PostgreSQL instance."
  );
}
const url = `${baseUrl.split("?")[0]}?schema=${TEST_SCHEMA}`;

let prisma: PrismaClient;

before(() => {
  // A schema of its own, migrated from scratch, so the suite never competes
  // with development data.
  execFileSync("npx", ["prisma", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url },
    stdio: "pipe",
  });
  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
});

after(async () => {
  await prisma?.$disconnect();
  const admin = new PrismaClient({ adapter: new PrismaPg({ connectionString: baseUrl }) });
  await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${TEST_SCHEMA}" CASCADE`);
  await admin.$disconnect();
});

beforeEach(async () => {
  await prisma.$executeRawUnsafe(
    `TRUNCATE "Stock","Attribute","Media","Translation","Content","PriceOverride",
             "OrderRequestItem","OrderRequest","Product","Category",
             "ImportLog","ImportSnapshot" RESTART IDENTITY CASCADE`
  );
});

/** Validate and apply a products feed, confirming when it stops for a human. */
async function importFeed(file: string, baseline?: CatalogueBaseline) {
  const result = validateImport("products", fixture(file), baseline ? { baseline } : {});
  return applyImport(prisma, result, { fileName: file, confirmedBy: "test" });
}

async function baselineFromDb(): Promise<CatalogueBaseline> {
  const rows = await prisma.product.findMany({ include: { stock: true } });
  return {
    positions: rows.map((p) => ({
      article: p.article,
      priceEur: Number(p.priceEur),
      lifecycle: p.lifecycle,
      inStock: p.stock.reduce((a, s) => a + s.qty, 0) > 0,
    })),
  };
}

// ─────────────────────────────────────────────────────────────────────────────

describe("writing a feed", () => {
  test("creates every position, unpublished, with stock split by warehouse", async () => {
    const out = await importFeed("products_valid.csv");
    assert.equal(out.created, 25);
    assert.equal(out.updated, 0);
    assert.equal(out.missing, 0);

    assert.equal(await prisma.product.count(), 25);
    assert.equal(
      await prisma.product.count({ where: { isPublished: true } }),
      0,
      "a freshly imported position must not be exposed until a human looks at it"
    );

    const sigma = await prisma.product.findUnique({
      where: { article: "115.770.SI.5" },
      include: { stock: true },
    });
    assert.ok(sigma);
    assert.equal(sigma.article, "115.770.SI.5", "the article must survive the write byte-for-byte");
    assert.equal(sigma.articleNormalized, "115770SI5");
    assert.equal(sigma.priceEur.toFixed(2), "142.00");
    assert.equal(sigma.unit, "PIECE");
    assert.equal(sigma.stock.length, 2);
    assert.equal(sigma.stock.find((s) => s.warehouse === "KYIV")!.qty, 0);
    assert.equal(sigma.stock.find((s) => s.warehouse === "TRANSIT")!.qty, 0);
    assert.equal(
      sigma.stock.find((s) => s.warehouse === "KYIV")!.eta?.toISOString().slice(0, 10),
      "2026-09-15"
    );
  });

  test("a slug is generated once and survives a rename", async () => {
    await importFeed("products_valid.csv");
    const before = await prisma.product.findUnique({ where: { article: "115.770.SI.5" } });
    assert.ok(before!.slug.startsWith("115-770-si-5"), `unexpected slug: ${before!.slug}`);

    // Same feed, different name for that position.
    const renamed = fixture("products_valid.csv")
      .toString("utf8")
      .replace("Geberit Sigma20 клавіша змиву, білий/хром", "Geberit Sigma20 нова назва повністю інша");
    const result = validateImport("products", renamed);
    await applyImport(prisma, result, { fileName: "renamed.csv", confirmedBy: "test" });

    const after = await prisma.product.findUnique({ where: { article: "115.770.SI.5" } });
    assert.equal(after!.nameUk, "Geberit Sigma20 нова назва повністю інша", "the name should update");
    assert.equal(after!.slug, before!.slug, "the URL must not move when a product is renamed");
  });

  test("a second import updates rather than duplicates", async () => {
    await importFeed("products_valid.csv");
    const out = await importFeed("products_valid.csv", await baselineFromDb());
    assert.equal(out.created, 0);
    assert.equal(out.updated, 25);
    assert.equal(await prisma.product.count(), 25);
  });
});

describe("the feed is a full snapshot", () => {
  test("absent articles are flagged and unpublished, never deleted", async () => {
    await importFeed("products_valid.csv");
    // Publish everything, as an editor would have done.
    await prisma.product.updateMany({ data: { isPublished: true } });

    const out = await importFeed("products_feed_b.csv", await baselineFromDb());
    assert.equal(out.missing, 10);

    assert.equal(await prisma.product.count(), 25, "nothing may be deleted, ever");
    const missing = await prisma.product.findMany({ where: { missingInFeed: true } });
    assert.equal(missing.length, 10);
    assert.ok(missing.every((p) => p.isPublished === false), "a vanished article must come off the storefront");
    assert.ok(missing.every((p) => p.missingFeedCount === 1));

    const present = await prisma.product.findMany({ where: { missingInFeed: false } });
    assert.equal(present.length, 15);
    assert.ok(present.every((p) => p.isPublished === true), "positions still in the feed keep their publication");
  });

  test("consecutive absences accumulate toward the three-feed review rule", async () => {
    await importFeed("products_valid.csv");
    await importFeed("products_feed_b.csv", await baselineFromDb());
    await importFeed("products_feed_b.csv", await baselineFromDb());
    await importFeed("products_feed_b.csv", await baselineFromDb());

    const missing = await prisma.product.findMany({ where: { missingInFeed: true } });
    assert.equal(missing.length, 10);
    assert.ok(missing.every((p) => p.missingFeedCount === 3));
    assert.equal(await prisma.product.count(), 25);
  });

  test("an article returning to the feed is cleared and its counter reset", async () => {
    await importFeed("products_valid.csv");
    await importFeed("products_feed_b.csv", await baselineFromDb());
    await importFeed("products_valid.csv", await baselineFromDb());

    assert.equal(await prisma.product.count({ where: { missingInFeed: true } }), 0);
    assert.equal(await prisma.product.count({ where: { missingFeedCount: { gt: 0 } } }), 0);
  });
});

describe("automatic data cannot overwrite manual data", () => {
  test("publication, category, collection and editorial content survive an import", async () => {
    await importFeed("products_valid.csv");

    const target = await prisma.product.findUniqueOrThrow({ where: { article: "111.300.00.5" } });
    const category = await prisma.category.create({
      data: { path: "Ручна категорія", slug: "manual-category", nameUk: "Ручна категорія", level: 1 },
    });
    await prisma.product.update({
      where: { id: target.id },
      data: { isPublished: true, categoryId: category.id, collection: "Duofix", isSparePart: true },
    });
    await prisma.content.create({
      data: {
        productId: target.id,
        locale: "uk",
        description: "Текст, написаний редактором.",
        metaTitle: "Редакторський заголовок",
        updatedBy: "editor",
      },
    });

    // Two further imports, one of them with a changed price for this position.
    await importFeed("products_valid.csv", await baselineFromDb());
    const bumped = fixture("products_valid.csv").toString("utf8").replace(";289.50;", ";301.00;");
    await applyImport(prisma, validateImport("products", bumped), {
      fileName: "bumped.csv",
      confirmedBy: "test",
    });

    const after = await prisma.product.findUniqueOrThrow({
      where: { article: "111.300.00.5" },
      include: { content: true },
    });

    // Automatic column moved…
    assert.equal(after.priceEur.toFixed(2), "301.00");
    // …manual ones did not.
    assert.equal(after.isPublished, true, "an import must never unpublish a position that is in the feed");
    assert.equal(after.categoryId, category.id);
    assert.equal(after.collection, "Duofix");
    assert.equal(after.isSparePart, true);
    assert.equal(after.content.length, 1);
    assert.equal(after.content[0].description, "Текст, написаний редактором.");
    assert.equal(after.content[0].metaTitle, "Редакторський заголовок");
  });

  test("a price override outlives a full import", async () => {
    await importFeed("products_valid.csv");
    await prisma.priceOverride.create({
      data: { article: "115.770.SI.5", priceEur: "128.00", comment: "акція", createdBy: "manager" },
    });

    await importFeed("products_valid.csv", await baselineFromDb());

    const override = await prisma.priceOverride.findUnique({ where: { article: "115.770.SI.5" } });
    assert.ok(override, "a full import must not cancel an active override — that is their whole point");
    assert.equal(override.priceEur.toFixed(2), "128.00");
  });
});

describe("snapshot and rollback", () => {
  test("rollback restores the state from before the import, in one action", async () => {
    // Feed A, then editorial work on top of it.
    await importFeed("products_valid.csv");
    await prisma.product.updateMany({ data: { isPublished: true } });
    const afterA = await prisma.product.findMany({ orderBy: { article: "asc" } });
    const afterAStock = await prisma.stock.count();

    // Feed B loses ten positions.
    const out = await importFeed("products_feed_b.csv", await baselineFromDb());
    assert.equal(out.missing, 10);
    assert.equal(await prisma.product.count({ where: { missingInFeed: true } }), 10);

    await restoreSnapshot(prisma, out.snapshotId, { restoredBy: "test" });

    const restored = await prisma.product.findMany({ orderBy: { article: "asc" } });
    assert.equal(restored.length, afterA.length);
    assert.equal(await prisma.stock.count(), afterAStock);
    assert.equal(await prisma.product.count({ where: { missingInFeed: true } }), 0);
    assert.equal(await prisma.product.count({ where: { isPublished: true } }), 25);

    // Field-by-field, not just counts.
    for (let i = 0; i < restored.length; i++) {
      assert.equal(restored[i].article, afterA[i].article);
      assert.equal(restored[i].slug, afterA[i].slug);
      assert.equal(restored[i].priceEur.toFixed(2), afterA[i].priceEur.toFixed(2));
      assert.equal(restored[i].isPublished, afterA[i].isPublished);
      assert.equal(restored[i].missingFeedCount, afterA[i].missingFeedCount);
    }

    const snapshot = await prisma.importSnapshot.findUniqueOrThrow({ where: { id: out.snapshotId } });
    assert.ok(snapshot.restoredAt, "the snapshot should record that it was used");
    assert.equal(snapshot.restoredBy, "test");
  });

  test("the snapshot has a place for the search index, so rollback covers both", async () => {
    const out = await importFeed("products_valid.csv");
    const snapshot = await prisma.importSnapshot.findUniqueOrThrow({ where: { id: out.snapshotId } });
    assert.ok("searchState" in snapshot);
    // Null until B1 exists — there is no index to fall out of step with yet.
    assert.equal(snapshot.searchState, null);
  });

  test("every applied run is journalled against its snapshot", async () => {
    const out = await importFeed("products_valid.csv");
    const log = await prisma.importLog.findUniqueOrThrow({
      where: { id: out.logId },
      include: { snapshot: true },
    });
    assert.equal(log.status, "APPLIED");
    assert.equal(log.kind, "PRODUCTS");
    assert.equal(log.rowsTotal, 25);
    assert.equal(log.rowsAccepted, 25);
    assert.equal(log.snapshot?.id, out.snapshotId);
  });
});

describe("what may not be applied", () => {
  test("a rejected file is refused and nothing is written", async () => {
    const result = validateImport("products", fixture("products_vat_not_included.csv"));
    await assert.rejects(
      () => applyImport(prisma, result, { fileName: "bad.csv", confirmedBy: "test" }),
      ImportApplyError
    );
    assert.equal(await prisma.product.count(), 0);
    assert.equal(await prisma.importSnapshot.count(), 0, "a refused file must not leave a snapshot behind");
  });

  test("a file that stopped for confirmation may not be applied unconfirmed", async () => {
    await importFeed("products_valid.csv");
    const result = validateImport("products", fixture("products_shrunk.csv"), {
      baseline: await baselineFromDb(),
    });
    assert.equal(result.verdict, "needs_confirmation");

    await assert.rejects(
      () => applyImport(prisma, result, { fileName: "shrunk.csv" }),
      ImportApplyError,
      "the contract's wait-for-a-human must be enforced here, not left to the caller"
    );
    assert.equal(await prisma.product.count({ where: { missingInFeed: true } }), 0);
  });
});

describe("subordinate files", () => {
  test("categories build the tree and set the product's one category", async () => {
    await importFeed("products_valid.csv");
    const csv =
      "﻿" +
      '"article";"category_path";"collection";"is_spare_part"\r\n' +
      '"115.770.SI.5";"Змивні клавіші/Sigma";"Sigma";"0"\r\n' +
      '"241.089.00.1";"Запчастини/Клапани/Мембранні";"";"1"\r\n' +
      '"#EOF";2\r\n';
    const result = validateImport("categories", csv, {
      knownArticles: (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article),
    });
    assert.equal(result.verdict, "accepted");
    await applyImport(prisma, result, { fileName: "categories.csv", confirmedBy: "test" });

    const sigma = await prisma.product.findUniqueOrThrow({
      where: { article: "115.770.SI.5" },
      include: { category: { include: { parent: true } } },
    });
    assert.equal(sigma.category?.nameUk, "Sigma");
    assert.equal(sigma.category?.level, 2);
    assert.equal(sigma.category?.parent?.nameUk, "Змивні клавіші");
    assert.equal(sigma.collection, "Sigma");
    assert.equal(sigma.isSparePart, false);

    const valve = await prisma.product.findUniqueOrThrow({
      where: { article: "241.089.00.1" },
      include: { category: true },
    });
    assert.equal(valve.category?.level, 3);
    assert.equal(valve.isSparePart, true);
  });

  test("attributes and translations attach to the right products", async () => {
    await importFeed("products_valid.csv");
    const known = (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article);

    const attrs = validateImport("attributes", fixture("attributes_valid.csv"), { knownArticles: known });
    await applyImport(prisma, attrs, { fileName: "attributes.csv", confirmedBy: "test" });

    const sigma = await prisma.product.findUniqueOrThrow({
      where: { article: "115.770.SI.5" },
      include: { attributes: true },
    });
    assert.equal(sigma.attributes.length, 4);
    const width = sigma.attributes.find((a) => a.key === "width")!;
    assert.equal(width.value, "212");
    assert.equal(width.unit, "мм");

    const csv =
      "﻿" +
      '"article";"locale";"field";"value"\r\n' +
      '"115.770.SI.5";"en";"name";"Sigma20 flush plate"\r\n' +
      '"115.770.SI.5";"ru";"name";"Sigma20 клавиша смыва"\r\n' +
      '"#EOF";2\r\n';
    const tr = validateImport("translations", csv, { knownArticles: known });
    await applyImport(prisma, tr, { fileName: "translations.csv", confirmedBy: "test" });

    const rows = await prisma.translation.findMany({ where: { entityId: sigma.id } });
    assert.equal(rows.length, 2);
    assert.deepEqual(rows.map((r) => r.locale).sort(), ["en", "ru"]);
    assert.ok(!rows.some((r) => r.locale === "uk"), "uk is the canonical value on Product, not a translation row");
  });

  test("a partial attributes file replaces only the articles it mentions", async () => {
    await importFeed("products_valid.csv");
    const known = (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article);
    await applyImport(
      prisma,
      validateImport("attributes", fixture("attributes_valid.csv"), { knownArticles: known }),
      { fileName: "attributes.csv", confirmedBy: "test" }
    );
    const before = await prisma.attribute.count();

    const csv =
      "﻿" +
      '"article";"attr_key";"attr_value";"unit"\r\n' +
      '"115.770.SI.5";"color";"чорний";""\r\n' +
      '"#EOF";1\r\n';
    await applyImport(prisma, validateImport("attributes", csv, { knownArticles: known }), {
      fileName: "partial.csv",
      confirmedBy: "test",
    });

    const sigma = await prisma.product.findUniqueOrThrow({
      where: { article: "115.770.SI.5" },
      include: { attributes: true },
    });
    assert.equal(sigma.attributes.length, 1, "the mentioned article is replaced wholesale");
    assert.equal(sigma.attributes[0].value, "чорний");

    const others = await prisma.attribute.count();
    assert.equal(others, before - 4 + 1, "articles the file never mentioned keep their attributes");
  });
});

describe("price overrides", () => {
  const CURRENT = new Map([
    ["115.770.SI.5", { priceEur: 142.0, nameUk: "Sigma20" }],
    ["111.300.00.5", { priceEur: 289.5, nameUk: "Duofix" }],
    ["115.883.SN.1", { priceEur: 168.4, nameUk: "Sigma30" }],
    ["500.800.01.2", { priceEur: 318.9, nameUk: "iCon" }],
  ]);

  async function validateOverrides(file: string) {
    return validateImport("price_overrides", fixture(file), {
      knownArticles: (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article),
      currentPrices: CURRENT,
      today: new Date("2026-08-14"),
    });
  }

  test("a slipped decimal point is not applied without confirmation", async () => {
    await importFeed("products_valid.csv");
    const result = await validateOverrides("price_overrides_one_slip.csv");

    // 14.20 in place of 142.00 is a 90 % fall — flagged, and one flagged line
    // in four is not over the 25 % blocking threshold, so the file stops for a
    // human rather than being refused outright.
    assert.equal(result.verdict, "needs_confirmation");
    const slipped = result.preview!.find((p) => p.article === "115.770.SI.5")!;
    assert.equal(slipped.exceedsThreshold, true);
    assert.equal(slipped.deltaRatio!.toFixed(4), "-0.9000", "14.20 for 142.00 is a 90 % fall");

    await assert.rejects(
      () => applyPriceOverrides(prisma, result, { fileName: "slip.csv", confirmedBy: "manager" }),
      (e: Error) => e instanceof ImportApplyError && /115\.770\.SI\.5/.test(e.message),
      "the flagged line must be named in the refusal, not refused anonymously"
    );
    assert.equal(await prisma.priceOverride.count(), 0, "nothing may be written by a refused apply");
  });

  test("confirming some lines does not let the flagged one through", async () => {
    await importFeed("products_valid.csv");
    const result = await validateOverrides("price_overrides_one_slip.csv");
    await assert.rejects(
      () =>
        applyPriceOverrides(prisma, result, {
          fileName: "slip.csv",
          confirmedBy: "manager",
          confirmedArticles: ["111.300.00.5", "500.800.01.2"],
        }),
      ImportApplyError
    );
    assert.equal(await prisma.priceOverride.count(), 0);
  });

  test("naming the flagged article applies the file", async () => {
    await importFeed("products_valid.csv");
    const result = await validateOverrides("price_overrides_one_slip.csv");
    const out = await applyPriceOverrides(prisma, result, {
      fileName: "slip.csv",
      confirmedBy: "manager",
      confirmedArticles: ["115.770.SI.5"],
    });
    assert.equal(out.created, 4);
    assert.equal(await prisma.priceOverride.count(), 4);
    const o = await prisma.priceOverride.findUniqueOrThrow({ where: { article: "115.770.SI.5" } });
    assert.equal(o.priceEur.toFixed(2), "14.20");
    assert.equal(o.createdBy, "manager");
  });

  test("a file where most lines slipped is blocked outright", async () => {
    await importFeed("products_valid.csv");
    const result = await validateOverrides("price_overrides_decimal_slip.csv");
    assert.equal(result.verdict, "rejected", "3 of 4 lines over threshold is a malformed file");
    await assert.rejects(
      () =>
        applyPriceOverrides(prisma, result, {
          fileName: "slip.csv",
          confirmedBy: "manager",
          confirmedArticles: ["115.770.SI.5", "111.300.00.5", "115.883.SN.1"],
        }),
      ImportApplyError,
      "no amount of confirmation may apply a file validation rejected"
    );
    assert.equal(await prisma.priceOverride.count(), 0);
  });

  test("a sound file still cannot be applied unattended", async () => {
    await importFeed("products_valid.csv");
    const result = await validateOverrides("price_overrides_valid.csv");
    await assert.rejects(
      () => applyPriceOverrides(prisma, result, { fileName: "ok.csv", confirmedBy: "" }),
      ImportApplyError
    );
  });

  test("re-importing an article replaces its override rather than stacking", async () => {
    await importFeed("products_valid.csv");
    const first = await validateOverrides("price_overrides_valid.csv");
    await applyPriceOverrides(prisma, first, { fileName: "a.csv", confirmedBy: "manager" });
    assert.equal(await prisma.priceOverride.count(), 4);

    const second = await validateOverrides("price_overrides_valid.csv");
    const out = await applyPriceOverrides(prisma, second, { fileName: "b.csv", confirmedBy: "manager" });
    assert.equal(out.updated, 4);
    assert.equal(out.created, 0);
    assert.equal(await prisma.priceOverride.count(), 4, "one active override per article");
  });

  test("applying overrides is snapshotted and can be rolled back", async () => {
    await importFeed("products_valid.csv");
    const out = await applyPriceOverrides(prisma, await validateOverrides("price_overrides_valid.csv"), {
      fileName: "ok.csv",
      confirmedBy: "manager",
    });
    assert.equal(await prisma.priceOverride.count(), 4);

    await restoreSnapshot(prisma, out.snapshotId, { restoredBy: "manager" });
    assert.equal(await prisma.priceOverride.count(), 0, "rollback returns to before the overrides existed");
  });

  test("the active-override list puts open-ended ones first", async () => {
    await importFeed("products_valid.csv");
    await applyPriceOverrides(prisma, await validateOverrides("price_overrides_valid.csv"), {
      fileName: "ok.csv",
      confirmedBy: "manager",
    });
    const active = await listActiveOverrides(prisma, new Date("2026-08-14"));
    assert.equal(active.length, 4);
    assert.equal(active[0].validUntil, null, "open-ended overrides drift silently and must surface first");
    assert.ok(active[0].product.article);
  });
});

describe("the EUR rate", () => {
  test("changing the rate moves hryvnia prices without touching euro ones", async () => {
    await importFeed("products_valid.csv");
    const product = await prisma.product.findUniqueOrThrow({ where: { article: "115.770.SI.5" } });

    await setEurRate(prisma, "45.00", "admin");
    const at45 = resolvePrice({ priceEur: product.priceEur, globalRate: await getEurRate(prisma) });
    assert.equal(at45.eur, "142.00");
    assert.equal(at45.uah, "6390.00");

    await setEurRate(prisma, "47.25", "admin");
    const at4725 = resolvePrice({ priceEur: product.priceEur, globalRate: await getEurRate(prisma) });
    assert.equal(at4725.eur, "142.00", "the stored euro price is untouched by a rate change");
    assert.equal(at4725.uah, "6709.50");
  });

  test("an override's own rate wins over the global one, end to end", async () => {
    await importFeed("products_valid.csv");
    await setEurRate(prisma, "45.00", "admin");
    await prisma.priceOverride.create({
      data: { article: "115.883.SN.1", priceEur: "175.00", rateOverride: "44.50", createdBy: "manager" },
    });

    const p = await prisma.product.findUniqueOrThrow({
      where: { article: "115.883.SN.1" },
      include: { priceOverride: true },
    });
    const price = resolvePrice({
      priceEur: p.priceEur,
      override: p.priceOverride,
      globalRate: await getEurRate(prisma),
    });
    assert.equal(price.eur, "175.00");
    assert.equal(price.uah, "7787.50");
    assert.equal(price.rateSource, "override");
  });

  test("an unset rate refuses to guess", async () => {
    await prisma.setting.deleteMany({ where: { key: "eur_rate" } });
    await assert.rejects(() => getEurRate(prisma), SettingMissingError);
  });
});
