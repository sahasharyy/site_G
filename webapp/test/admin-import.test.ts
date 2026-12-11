/**
 * The import round trip the admin panel drives (D2).
 *
 * The two claims the brief asks to be checkable:
 *
 *   - a corrupt file is journalled and **changes nothing**;
 *   - a rollback puts the previous state back, in one action.
 *
 * In a database of its own, because proving a rollback means actually
 * destroying and restoring a catalogue, which is not something to do to
 * anybody's working data. The screens that drive this are checked over HTTP in
 * test/e2e/admin-panel.test.ts.
 */

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import {
  applyImport,
  logRejectedImport,
  restoreSnapshot,
  validateImport,
  NO_SEARCH_INDEX,
} from "../src/lib/import";
import { buildValidationContext } from "../src/lib/admin/import-run";

let db: TestDatabase;

const fixture = (name: string) => readFile(`test/fixtures/${name}`);

before(async () => {
  db = await createTestDatabase("geberit_test_admin_import");
});

after(async () => {
  await db.drop();
});

beforeEach(async () => {
  await db.prisma.importLog.deleteMany();
  await db.prisma.importSnapshot.deleteMany();
  await db.prisma.stock.deleteMany();
  await db.prisma.product.deleteMany();
});

/** Load the starting catalogue the way the panel would. */
async function seedCatalogue(): Promise<number> {
  const bytes = await fixture("products_valid.csv");
  const ctx = await buildValidationContext(db.prisma, "products");
  const result = validateImport("products", bytes, ctx);
  assert.notEqual(result.verdict, "rejected", "the starting fixture should be valid");
  await applyImport(db.prisma, result, {
    fileName: "products_valid.csv",
    confirmedBy: "test",
    search: NO_SEARCH_INDEX,
    timeoutMs: 60_000,
  });
  return db.prisma.product.count();
}

describe("a corrupt file changes nothing", () => {
  test("it is refused, journalled, and the catalogue is untouched", async () => {
    const before = await seedCatalogue();
    assert.ok(before > 0, "nothing to protect");

    const snapshotOfNames = await db.prisma.product.findMany({
      select: { article: true, nameUk: true, priceEur: true },
      orderBy: { article: "asc" },
    });

    // vat_included ≠ 1 is a file-wide fault: the whole file is refused rather
    // than the bad rows dropped, because a price column meaning something
    // different from what the header claims cannot be salvaged row by row.
    const bytes = await fixture("products_vat_not_included.csv");
    const ctx = await buildValidationContext(db.prisma, "products");
    const result = validateImport("products", bytes, ctx);

    assert.equal(result.verdict, "rejected", "a file with vat_included≠1 must be rejected");
    assert.equal(result.rowsAccepted, 0, "a rejected file should contribute no rows");

    // Applying it is refused outright, not partially performed.
    await assert.rejects(
      () =>
        applyImport(db.prisma, result, {
          fileName: "products_vat_not_included.csv",
          confirmedBy: "test",
          search: NO_SEARCH_INDEX,
        }),
      /rejected/i
    );

    // The panel journals the attempt so it is visible rather than silent.
    await logRejectedImport(db.prisma, result, {
      fileName: "products_vat_not_included.csv",
      attemptedBy: "test",
    });

    const log = await db.prisma.importLog.findFirst({ orderBy: { startedAt: "desc" } });
    assert.ok(log, "the rejected run was not journalled");
    assert.equal(log.status, "REJECTED");
    assert.equal(log.snapshotId, null, "a rejected run should take no snapshot");
    assert.ok(Array.isArray(log.errors) && log.errors.length > 0, "the journal records no reasons");

    // And the catalogue is exactly as it was.
    const after = await db.prisma.product.findMany({
      select: { article: true, nameUk: true, priceEur: true },
      orderBy: { article: "asc" },
    });
    assert.equal(after.length, before);
    assert.deepEqual(
      after.map((p) => `${p.article}|${p.nameUk}|${p.priceEur}`),
      snapshotOfNames.map((p) => `${p.article}|${p.nameUk}|${p.priceEur}`)
    );
  });
});

describe("rollback returns the previous state", () => {
  test("one action puts back what the import replaced", async () => {
    await seedCatalogue();

    // The key has to include publication and the missing-feed bookkeeping.
    // Names and prices alone would not do: the second feed omits ten articles
    // rather than changing them, and an omitted article is unpublished and
    // flagged — never deleted — so its name and price stay exactly as they were.
    const key = (p: {
      article: string;
      nameUk: string;
      priceEur: unknown;
      isPublished: boolean;
      missingInFeed: boolean;
      missingFeedCount: number;
    }) => `${p.article}|${p.nameUk}|${p.priceEur}|${p.isPublished}|${p.missingInFeed}|${p.missingFeedCount}`;

    const select = {
      article: true,
      nameUk: true,
      priceEur: true,
      isPublished: true,
      missingInFeed: true,
      missingFeedCount: true,
    } as const;

    const before = await db.prisma.product.findMany({ select, orderBy: { article: "asc" } });
    const beforeKey = before.map(key).join("\n");

    // A second, different feed: fewer positions and changed prices.
    const bytes = await fixture("products_feed_b.csv");
    const ctx = await buildValidationContext(db.prisma, "products");
    const result = validateImport("products", bytes, ctx);
    assert.notEqual(result.verdict, "rejected");

    const outcome = await applyImport(db.prisma, result, {
      fileName: "products_feed_b.csv",
      confirmedBy: "test",
      search: NO_SEARCH_INDEX,
      timeoutMs: 60_000,
    });

    const between = await db.prisma.product.findMany({ select, orderBy: { article: "asc" } });
    assert.notEqual(
      between.map(key).join("\n"),
      beforeKey,
      "the second feed changed nothing — the test proves nothing"
    );
    assert.ok(
      between.some((p) => p.missingInFeed),
      "articles absent from the second feed should be flagged"
    );

    // One action.
    await restoreSnapshot(db.prisma, outcome.snapshotId, {
      restoredBy: "test",
      search: NO_SEARCH_INDEX,
    });

    const after = await db.prisma.product.findMany({ select, orderBy: { article: "asc" } });
    assert.equal(after.map(key).join("\n"), beforeKey, "the catalogue was not restored");
  });

  test("the snapshot records who rolled it back and when", async () => {
    await seedCatalogue();
    const bytes = await fixture("products_feed_b.csv");
    const ctx = await buildValidationContext(db.prisma, "products");
    const result = validateImport("products", bytes, ctx);
    const outcome = await applyImport(db.prisma, result, {
      fileName: "products_feed_b.csv",
      confirmedBy: "test",
      search: NO_SEARCH_INDEX,
      timeoutMs: 60_000,
    });

    await restoreSnapshot(db.prisma, outcome.snapshotId, {
      restoredBy: "olena",
      search: NO_SEARCH_INDEX,
    });

    const snapshot = await db.prisma.importSnapshot.findUniqueOrThrow({
      where: { id: outcome.snapshotId },
    });
    assert.equal(snapshot.restoredBy, "olena");
    assert.ok(snapshot.restoredAt instanceof Date);
  });
});

describe("the context the panel builds for validation", () => {
  test("compares lifecycle in the feed's spelling, not the database's", async () => {
    await seedCatalogue();
    const ctx = await buildValidationContext(db.prisma, "products");

    // The database stores ACTIVE and the feed writes "active". A baseline built
    // in the wrong casing makes every import look as though every position
    // changed lifecycle, which trips the Level 3 anomaly guard on every run.
    assert.ok(ctx.baseline, "no baseline was built");
    for (const position of ctx.baseline.positions) {
      assert.equal(
        position.lifecycle,
        position.lifecycle.toLowerCase(),
        `baseline lifecycle "${position.lifecycle}" is not in feed spelling`
      );
    }

    // And a re-import of the same file is therefore unremarkable.
    const bytes = await fixture("products_valid.csv");
    const result = validateImport("products", bytes, ctx);
    assert.notEqual(
      result.verdict,
      "needs_confirmation",
      "re-importing an identical feed should not look like an anomaly"
    );
  });

  test("current prices are supplied only where they are used", async () => {
    await seedCatalogue();
    // The override preview needs them; a products import does not, and building
    // the map for every run would be work done to be thrown away.
    const forOverrides = await buildValidationContext(db.prisma, "price_overrides");
    assert.ok(forOverrides.currentPrices && forOverrides.currentPrices.size > 0);

    const forProducts = await buildValidationContext(db.prisma, "products");
    assert.equal(forProducts.currentPrices, undefined);
  });
});

describe("an import does not throw away mirrored media", () => {
  async function importFile(kind: "products" | "media", file: string) {
    const ctx = await buildValidationContext(db.prisma, kind);
    const result = validateImport(kind, await fixture(file), ctx);
    assert.notEqual(result.verdict, "rejected", `${file} should validate`);
    await applyImport(db.prisma, result, { fileName: file, confirmedBy: "test", search: NO_SEARCH_INDEX, timeoutMs: 60_000 });
  }

  test("derivatives survive a media file that changed nothing", async () => {
    // Media rows are replaced wholesale on import. Without carrying the
    // mirroring bookkeeping across, a routine re-import would silently require
    // some 8 000 images to be fetched, re-encoded and re-uploaded — expensive,
    // legally gated, and invisible: the storefront would fall back to the
    // manufacturer's URLs and look fine.
    await importFile("products", "products_valid.csv");
    await importFile("media", "media.csv");
    const media = await db.prisma.media.findFirst({ where: { type: "PHOTO" } });
    assert.ok(media, "the fixture produced no media rows");

    await db.prisma.media.update({
      where: { id: media.id },
      data: { storageKey: "media/abc123/original.jpg", mirroredAt: new Date(), width: 1600, height: 1200, variants: [400, 800, 1200] },
    });

    await importFile("media", "media.csv");

    const after = await db.prisma.media.findFirst({ where: { productId: media.productId, url: media.url } });
    assert.ok(after, "the media row did not come back");
    assert.notEqual(after.mirroredAt, null, "the import discarded the mirror state");
    assert.deepEqual(after.variants, [400, 800, 1200]);
    assert.equal(after.storageKey, "media/abc123/original.jpg");
    assert.equal(after.width, 1600);
  });

  test("a row whose URL changed inherits nothing", async () => {
    // Derivatives belong to the URL that produced them; carrying them onto a
    // different URL would serve one product's photograph for another's.
    await importFile("products", "products_valid.csv");
    await importFile("media", "media.csv");
    const media = await db.prisma.media.findFirst({ where: { type: "PHOTO" } });
    assert.ok(media);

    await db.prisma.media.update({
      where: { id: media.id },
      data: { url: `${media.url}?different`, storageKey: "media/other/original.jpg", mirroredAt: new Date(), variants: [400] },
    });

    await importFile("media", "media.csv");

    const restored = await db.prisma.media.findFirst({ where: { productId: media.productId, url: media.url } });
    assert.ok(restored, "the feed's row should be back");
    assert.equal(restored.mirroredAt, null, "mirror state was inherited across a changed URL");
    assert.deepEqual(restored.variants, []);
  });
});
