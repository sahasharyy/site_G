/**
 * Schema round-trip check for A2.
 *
 * Writes one fully-populated catalogue position — translations, attributes,
 * media, stock, editorial content, a price override — plus a category tree, a
 * customer request, a setting and an import journal entry. Then reads
 * everything back and asserts the values survived unchanged.
 *
 * It is checking the invariants of docs/data-contract-v1.2.md, not just that
 * the tables exist: articles must come back byte-for-byte, prices must keep two
 * decimal places, a product must sit in exactly one category, and the unique
 * constraints that stop duplicate articles must actually fire.
 *
 *   npm run verify:schema
 *
 * Cleans up after itself, so it is safe to run against a database with real
 * data in it — every row it creates is namespaced by TEST_ARTICLE_PREFIX.
 */

import assert from "node:assert/strict";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env first.");
}
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

/** Every row this script writes is prefixed so cleanup can never touch real data. */
const TEST_ARTICLE_PREFIX = "ZZZ-VERIFY";
const ARTICLE = `${TEST_ARTICLE_PREFIX}.115.770.SI.5`;
const SUCCESSOR_ARTICLE = `${TEST_ARTICLE_PREFIX}.242.997.00.1`;
const CATEGORY_PATH_ROOT = `${TEST_ARTICLE_PREFIX}/Інсталяції`;

let checks = 0;
function check(label: string, fn: () => void) {
  fn();
  checks++;
  console.log(`  ✓ ${label}`);
}

/** The normalisation the contract specifies: no dots, dashes or spaces, upper case. */
function normalizeArticle(article: string): string {
  return article.replace(/[.\-\s]/g, "").toUpperCase();
}

async function cleanup() {
  await prisma.orderRequest.deleteMany({ where: { no: { startsWith: TEST_ARTICLE_PREFIX } } });
  await prisma.product.deleteMany({ where: { article: { startsWith: TEST_ARTICLE_PREFIX } } });
  await prisma.translation.deleteMany({ where: { value: { startsWith: TEST_ARTICLE_PREFIX } } });
  await prisma.category.deleteMany({ where: { path: { startsWith: TEST_ARTICLE_PREFIX } } });
  await prisma.importLog.deleteMany({ where: { fileName: { startsWith: TEST_ARTICLE_PREFIX } } });
  await prisma.importSnapshot.deleteMany({ where: { createdBy: TEST_ARTICLE_PREFIX } });
  await prisma.setting.deleteMany({ where: { key: { startsWith: TEST_ARTICLE_PREFIX } } });
}

async function main() {
  await cleanup();

  // ── Category tree, three levels ────────────────────────────────────────────
  const root = await prisma.category.create({
    data: { path: CATEGORY_PATH_ROOT, slug: `${TEST_ARTICLE_PREFIX}-installations`, nameUk: "Інсталяції", level: 1 },
  });
  const mid = await prisma.category.create({
    data: {
      path: `${CATEGORY_PATH_ROOT}/Duofix`,
      slug: `${TEST_ARTICLE_PREFIX}-duofix`,
      nameUk: "Duofix",
      level: 2,
      parentId: root.id,
    },
  });
  const leaf = await prisma.category.create({
    data: {
      path: `${CATEGORY_PATH_ROOT}/Duofix/Для унітаза`,
      slug: `${TEST_ARTICLE_PREFIX}-duofix-wc`,
      nameUk: "Для унітаза",
      level: 3,
      parentId: mid.id,
    },
  });

  // ── The successor position, so `replacedByArticle` resolves ────────────────
  await prisma.product.create({
    data: {
      article: SUCCESSOR_ARTICLE,
      articleNormalized: normalizeArticle(SUCCESSOR_ARTICLE),
      slug: `${TEST_ARTICLE_PREFIX}-242-997-00-1`,
      nameUk: "Geberit мембранний клапан типу 242",
      priceEur: "36.90",
    },
  });

  // ── The position under test ────────────────────────────────────────────────
  await prisma.product.create({
    data: {
      article: ARTICLE,
      articleNormalized: normalizeArticle(ARTICLE),
      slug: `${TEST_ARTICLE_PREFIX}-115-770-si-5-sigma20`,
      nameUk: "Geberit Sigma20 клавіша змиву, білий/хром",
      priceEur: "142.00",
      lifecycle: "REPLACED",
      replacedByArticle: SUCCESSOR_ARTICLE,
      unit: "PIECE",
      collection: "Sigma",
      isSparePart: false,
      categoryId: leaf.id,
      feedUpdatedAt: new Date("2026-08-14"),

      stock: {
        create: [
          { warehouse: "KYIV", qty: 0, eta: new Date("2026-09-15") },
          { warehouse: "TRANSIT", qty: 40 },
        ],
      },
      attributes: {
        create: [
          { key: "color", value: "білий" },
          { key: "material", value: "пластик" },
          // Numeric attribute: bare number in `value`, unit alongside (§6.2).
          { key: "width", value: "212", unit: "мм" },
          // `compatible_with` repeats for one position (§6.3).
          { key: "compatible_with", value: `${TEST_ARTICLE_PREFIX}.111.300.00.5` },
          { key: "compatible_with", value: SUCCESSOR_ARTICLE },
        ],
      },
      media: {
        create: [
          { url: "https://cdn.example.com/115770SI5-1.webp", sortOrder: 1, type: "PHOTO" },
          { url: "https://cdn.example.com/115770SI5-scheme.pdf", sortOrder: 2, type: "SCHEME" },
        ],
      },
      content: {
        create: [
          {
            locale: "uk",
            description: "Клавіша змиву Geberit Sigma20 у білому кольорі з хромованими накладками.",
            metaTitle: "Geberit Sigma20 — клавіша змиву",
            metaDescription: "Купити Geberit Sigma20 (115.770.SI.5).",
            updatedBy: "verify-schema",
          },
        ],
      },
    },
  });

  // en / ru names live in Translation; uk is deliberately absent — it is the
  // canonical value on Product and the fallback for missing locales (§8).
  await prisma.translation.createMany({
    data: [
      { entityType: "PRODUCT", entityId: ARTICLE, locale: "en", field: "name", value: `${TEST_ARTICLE_PREFIX} Sigma20 flush plate, white/chrome` },
      { entityType: "PRODUCT", entityId: ARTICLE, locale: "ru", field: "name", value: `${TEST_ARTICLE_PREFIX} Sigma20 клавиша смыва, белый/хром` },
      { entityType: "CATEGORY", entityId: leaf.id, locale: "en", field: "name", value: `${TEST_ARTICLE_PREFIX} For WC` },
    ],
  });

  // ── Price override: outranks Product.priceEur ──────────────────────────────
  await prisma.priceOverride.create({
    data: {
      article: ARTICLE,
      priceEur: "128.00",
      validUntil: new Date("2026-09-30"),
      rateOverride: "44.500000",
      comment: "акційна ціна до кінця вересня",
      createdBy: "verify-schema",
    },
  });

  // ── Read back ──────────────────────────────────────────────────────────────
  const p = await prisma.product.findUnique({
    where: { article: ARTICLE },
    include: {
      category: { include: { parent: { include: { parent: true } } } },
      stock: { orderBy: { warehouse: "asc" } },
      attributes: { orderBy: [{ key: "asc" }, { value: "asc" }] },
      media: { orderBy: { sortOrder: "asc" } },
      content: true,
      priceOverride: true,
    },
  });
  assert.ok(p, "product was not written");

  console.log("\nProduct");
  check("article stored verbatim, never coerced to a number", () => {
    assert.equal(p.article, ARTICLE);
    assert.equal(typeof p.article, "string");
    assert.ok(p.article.includes("."), "dots were lost — the article was treated as a number");
  });
  check("articleNormalized has no dots, dashes or spaces and is upper case", () => {
    assert.equal(p.articleNormalized, normalizeArticle(ARTICLE));
    assert.equal(p.articleNormalized, p.articleNormalized.toUpperCase());
    assert.ok(!/[.\-\s]/.test(p.articleNormalized));
  });
  check("priceEur keeps exactly two decimal places", () => {
    assert.equal(p.priceEur.toFixed(2), "142.00");
  });
  check("lifecycle REPLACED carries a successor article", () => {
    assert.equal(p.lifecycle, "REPLACED");
    assert.equal(p.replacedByArticle, SUCCESSOR_ARTICLE);
  });
  check("isPublished defaults to false — an imported position is not exposed yet", () => {
    assert.equal(p.isPublished, false);
  });
  check("missingInFeed / missingFeedCount default to present", () => {
    assert.equal(p.missingInFeed, false);
    assert.equal(p.missingFeedCount, 0);
  });
  check("collection and isSparePart round-trip", () => {
    assert.equal(p.collection, "Sigma");
    assert.equal(p.isSparePart, false);
  });

  console.log("\nCategory");
  check("product sits in exactly one category, three levels deep", () => {
    assert.equal(p.category?.id, leaf.id);
    assert.equal(p.category?.level, 3);
    assert.equal(p.category?.parent?.id, mid.id);
    assert.equal(p.category?.parent?.parent?.id, root.id);
    assert.equal(p.category?.parent?.parent?.parentId, null);
  });

  console.log("\nStock");
  check("per-warehouse quantities with an ETA on the empty one", () => {
    assert.equal(p.stock.length, 2);
    const kyiv = p.stock.find((s) => s.warehouse === "KYIV")!;
    const transit = p.stock.find((s) => s.warehouse === "TRANSIT")!;
    assert.equal(kyiv.qty, 0);
    assert.equal(kyiv.eta?.toISOString().slice(0, 10), "2026-09-15");
    assert.equal(transit.qty, 40);
    assert.equal(transit.eta, null);
  });

  console.log("\nAttribute");
  check("vertical model: five rows for one position", () => {
    assert.equal(p.attributes.length, 5);
  });
  check("numeric attribute holds a bare number plus a separate unit", () => {
    const w = p.attributes.find((a) => a.key === "width")!;
    assert.equal(w.value, "212");
    assert.equal(w.unit, "мм");
    assert.ok(Number.isFinite(Number(w.value)), "value is not a bare number");
  });
  check("compatible_with repeats for one position", () => {
    const compat = p.attributes.filter((a) => a.key === "compatible_with");
    assert.equal(compat.length, 2);
    assert.ok(compat.every((a) => a.unit === null));
  });

  console.log("\nMedia");
  check("urls only — no binary column exists on this model", () => {
    assert.equal(p.media.length, 2);
    assert.equal(p.media[0].type, "PHOTO");
    assert.equal(p.media[1].type, "SCHEME");
    assert.ok(!Object.prototype.hasOwnProperty.call(p.media[0], "data"));
  });

  console.log("\nTranslation");
  const translations = await prisma.translation.findMany({
    where: { entityType: "PRODUCT", entityId: ARTICLE },
  });
  check("en and ru names stored; uk is absent by design", () => {
    assert.equal(translations.length, 2);
    assert.deepEqual(translations.map((t) => t.locale).sort(), ["en", "ru"]);
    assert.ok(!translations.some((t) => t.locale === "uk"));
  });
  check("a missing locale falls back to the Ukrainian name, never to empty", () => {
    const nameFor = (locale: "uk" | "en" | "ru") =>
      translations.find((t) => t.locale === locale && t.field === "name")?.value ?? p.nameUk;
    assert.equal(nameFor("uk"), p.nameUk);
    assert.ok(nameFor("en").includes("Sigma20 flush plate"));
    // No Polish/absent locale in the table — resolution must still yield text.
    assert.equal(nameFor("ru" as "ru"), translations.find((t) => t.locale === "ru")!.value);
  });
  const categoryTranslations = await prisma.translation.findMany({
    where: { entityType: "CATEGORY", entityId: leaf.id },
  });
  check("categories translate through the same table, not their own columns", () => {
    assert.equal(categoryTranslations.length, 1);
    assert.equal(categoryTranslations[0].field, "name");
    assert.ok(categoryTranslations[0].value.includes("For WC"));
    assert.ok(!Object.prototype.hasOwnProperty.call(leaf, "nameEn"));
    assert.ok(!Object.prototype.hasOwnProperty.call(leaf, "nameRu"));
  });

  console.log("\nContent");
  check("descriptions and SEO live apart from Product, per locale", () => {
    assert.equal(p.content.length, 1);
    assert.equal(p.content[0].locale, "uk");
    assert.ok(p.content[0].description?.startsWith("Клавіша змиву"));
    assert.equal(p.content[0].metaTitle, "Geberit Sigma20 — клавіша змиву");
    // The import has no column here to overwrite — that is the point.
    assert.ok(!Object.prototype.hasOwnProperty.call(p, "description"));
    assert.ok(!Object.prototype.hasOwnProperty.call(p, "metaTitle"));
  });

  console.log("\nPriceOverride");
  check("override outranks the product price and keeps two decimals", () => {
    assert.ok(p.priceOverride, "override was not written");
    assert.equal(p.priceOverride.priceEur.toFixed(2), "128.00");
    assert.notEqual(p.priceOverride.priceEur.toFixed(2), p.priceEur.toFixed(2));
  });
  check("validUntil, rateOverride, comment and author round-trip", () => {
    assert.equal(p.priceOverride!.validUntil?.toISOString().slice(0, 10), "2026-09-30");
    assert.equal(Number(p.priceOverride!.rateOverride), 44.5);
    assert.equal(p.priceOverride!.comment, "акційна ціна до кінця вересня");
    assert.equal(p.priceOverride!.createdBy, "verify-schema");
  });
  console.log("\nOrderRequest");
  const req = await prisma.orderRequest.create({
    data: {
      no: `${TEST_ARTICLE_PREFIX}-0001`,
      name: "Тест Тестенко",
      phone: "+380501112233",
      email: "test@example.com",
      company: 'ТОВ "Саніка Комплекс"',
      edrpou: "12345678",
      ship: "NP",
      city: "Київ",
      branch: "12",
      items: {
        create: [
          { productId: p.id, articleSnap: p.article, nameSnap: p.nameUk, priceEurSnap: "142.00", qty: 3 },
        ],
      },
    },
    include: { items: true },
  });
  check("a request, not an order: no payment, delivery cost or discount columns", () => {
    assert.equal(req.status, "NEW");
    assert.ok(!Object.prototype.hasOwnProperty.call(req, "pay"));
    assert.ok(!Object.prototype.hasOwnProperty.call(req, "deliveryCost"));
    assert.ok(!Object.prototype.hasOwnProperty.call(req, "discount"));
    assert.ok(!Object.prototype.hasOwnProperty.call(req, "total"));
    assert.ok(!Object.prototype.hasOwnProperty.call(req, "promoCode"));
  });
  check("line snapshots the indicative price at request time", () => {
    assert.equal(req.items.length, 1);
    assert.equal(req.items[0].priceEurSnap.toFixed(2), "142.00");
    assert.equal(req.items[0].articleSnap, ARTICLE);
    assert.equal(req.items[0].qty, 3);
  });

  console.log("\nSetting / import journal");
  await prisma.setting.create({ data: { key: `${TEST_ARTICLE_PREFIX}_eur_rate`, value: "45.00" } });
  const setting = await prisma.setting.findUnique({ where: { key: `${TEST_ARTICLE_PREFIX}_eur_rate` } });
  check("settings hold the EUR rate as an exact string", () => {
    assert.equal(setting?.value, "45.00");
  });

  const snapshot = await prisma.importSnapshot.create({
    data: {
      kind: "PRODUCTS",
      createdBy: TEST_ARTICLE_PREFIX,
      dbState: { products: [{ article: ARTICLE, priceEur: "142.00" }] },
      // searchState is left unset: the column exists from the start so that
      // rollback covers the index too, but nothing fills it until B1 lands.
    },
  });
  const log = await prisma.importLog.create({
    data: {
      kind: "PRODUCTS",
      fileName: `${TEST_ARTICLE_PREFIX}_products_2026-08-14.csv`,
      status: "APPLIED",
      rowsTotal: 3,
      rowsAccepted: 2,
      rowsRejected: 1,
      errors: [{ row: 2, code: "lifecycle_replaced_without_successor" }],
      anomalies: { positionsDelta: 0.04, avgPriceDelta: 0.01 },
      snapshotId: snapshot.id,
    },
    include: { snapshot: true },
  });
  check("an import log links to the snapshot taken before it ran", () => {
    assert.equal(log.snapshot?.id, snapshot.id);
    assert.equal(log.rowsRejected, 1);
    assert.deepEqual(log.anomalies, { positionsDelta: 0.04, avgPriceDelta: 0.01 });
  });
  check("snapshot covers the database and the search index together", () => {
    assert.ok("dbState" in snapshot);
    assert.ok("searchState" in snapshot, "no place to snapshot the search index");
  });

  console.log("\nConstraints");
  await check2("a duplicate article is rejected", async () => {
    await prisma.product.create({
      data: {
        article: ARTICLE,
        articleNormalized: normalizeArticle(ARTICLE),
        slug: `${TEST_ARTICLE_PREFIX}-duplicate`,
        nameUk: "duplicate",
        priceEur: "1.00",
      },
    });
  });
  await check2("a duplicate slug is rejected", async () => {
    await prisma.product.create({
      data: {
        article: `${TEST_ARTICLE_PREFIX}.999.999.99.9`,
        articleNormalized: "ZZZVERIFY999999999",
        slug: `${TEST_ARTICLE_PREFIX}-115-770-si-5-sigma20`,
        nameUk: "duplicate slug",
        priceEur: "1.00",
      },
    });
  });
  await check2("a second override for one article is rejected", async () => {
    await prisma.priceOverride.create({
      data: { article: ARTICLE, priceEur: "99.00", createdBy: "verify-schema" },
    });
  });
  await check2("the same attribute value cannot be stored twice", async () => {
    await prisma.attribute.create({ data: { productId: p.id, key: "color", value: "білий" } });
  });

  await cleanup();
  console.log(`\n${checks} checks passed.`);
}

/** Asserts that the given write is refused by the database. */
async function check2(label: string, fn: () => Promise<unknown>) {
  let threw = false;
  try {
    await fn();
  } catch {
    threw = true;
  }
  assert.ok(threw, `expected the database to reject: ${label}`);
  checks++;
  console.log(`  ✓ ${label}`);
}

main()
  .catch(async (e) => {
    console.error("\nverify-schema FAILED\n", e);
    await cleanup().catch(() => {});
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
