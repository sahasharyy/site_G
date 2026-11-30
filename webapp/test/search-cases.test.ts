/**
 * Search quality (B2).
 *
 * The cases live in `test/search-cases.json` rather than in this file, so a
 * query that disappoints someone in the office can be added to the set without
 * touching any code. Each states a query and the article that must come back
 * first.
 *
 *   DATABASE_URL=… MEILI_HOST=… npm test
 */

import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { PrismaClient } from "../src/generated/prisma/client";
import { createTestDatabase, truncateAll, type TestDatabase } from "./helpers/test-db";
import { validateImport, applyImport } from "../src/lib/import";
import {
  makeSearchClient,
  reindexAll,
  searchProducts,
  normalizeArticleQuery,
  looksLikeArticle,
  articleVariantGroup,
  type IndexNames,
  type SearchQuery,
} from "../src/lib/search";
import { setEurRate } from "../src/lib/settings";
import { PRODUCT_INDEX_SETTINGS, SERIES_SPELLINGS } from "../src/lib/search/settings";
import { quoteFilterValue } from "../src/lib/search/query";
import type { Meilisearch } from "meilisearch";

const FIXTURES = join(import.meta.dirname, "fixtures");
const fixture = (name: string) => readFileSync(join(FIXTURES, name));

const meiliHost = process.env.MEILI_HOST;
if (!meiliHost) throw new Error("MEILI_HOST is not set — these tests need a running Meilisearch.");

const NAMES: IndexNames = { live: "test_cases_products", staging: "test_cases_products_staging" };

interface Case {
  name: string;
  group: string;
  query: SearchQuery;
  expectFirstArticle?: string | null;
  expectFirstVariantGroup?: string;
}
const CASES: Case[] = JSON.parse(readFileSync(join(import.meta.dirname, "search-cases.json"), "utf8")).cases;

let db: TestDatabase;
let prisma: PrismaClient;
let search: Meilisearch;

/** Spare parts, per the categories feed. Everything else is a finished good. */
const SPARE_PARTS = ["241.089.00.1", "242.997.00.1", "243.981.00.1", "240.691.00.1", "612.101.00.1"];

const TRANSLATIONS: [string, "en" | "ru", string][] = [
  ["115.770.SI.5", "en", "Sigma20 flush plate, white/chrome"],
  ["115.770.SI.5", "ru", "Sigma20 клавиша смыва, белый/хром"],
  ["154.440.00.1", "en", "CleanLine60 shower channel"],
  ["154.440.00.1", "ru", "CleanLine60 душевой канал"],
  ["500.800.01.2", "en", "iCon wall-hung WC Rimfree"],
  ["500.800.01.2", "ru", "iCon унитаз подвесной Rimfree"],
  ["146.140.11.1", "en", "AquaClean Tuma Classic shower toilet"],
];

before(async () => {
  db = await createTestDatabase("geberit_test_search_cases");
  prisma = db.prisma;
  search = makeSearchClient(meiliHost, process.env.MEILI_API_KEY);

  await truncateAll(prisma);
  await setEurRate(prisma, "45.00", "test");

  await applyImport(prisma, validateImport("products", fixture("products_search.csv")), {
    fileName: "products_search.csv",
    confirmedBy: "test",
  });

  const articles = (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article);

  // Categories carry the spare-part flag (contract §5).
  const rows = articles.map(
    (a) =>
      `"${a}";"${SPARE_PARTS.includes(a) ? "Запчастини" : "Товари"}";"${a.startsWith("115.") ? "Sigma" : ""}";"${
        SPARE_PARTS.includes(a) ? 1 : 0
      }"`
  );
  const cats =
    "﻿" +
    '"article";"category_path";"collection";"is_spare_part"\r\n' +
    rows.join("\r\n") +
    `\r\n"#EOF";${rows.length}\r\n`;
  await applyImport(prisma, validateImport("categories", cats, { knownArticles: articles }), {
    fileName: "categories.csv",
    confirmedBy: "test",
  });

  await applyImport(
    prisma,
    validateImport("attributes", fixture("attributes_valid.csv"), { knownArticles: articles }),
    { fileName: "attributes_valid.csv", confirmedBy: "test" }
  );

  const byArticle = new Map(
    (await prisma.product.findMany({ select: { id: true, article: true } })).map((p) => [p.article, p.id])
  );
  await prisma.translation.createMany({
    data: TRANSLATIONS.filter(([a]) => byArticle.has(a)).map(([a, locale, value]) => ({
      entityType: "PRODUCT" as const,
      entityId: byArticle.get(a)!,
      locale,
      field: "name",
      value,
    })),
  });

  await prisma.product.updateMany({ data: { isPublished: true } });
  await reindexAll(prisma, search, new Date(), NAMES);
});

after(async () => {
  await search.index(NAMES.live).delete().waitTask().catch(() => {});
  await search.index(NAMES.staging).delete().waitTask().catch(() => {});
  await db?.drop();
});

// ─────────────────────────────────────────────────────────────────────────────

describe("normalisation", () => {
  test("all four written forms collapse to one term", () => {
    const forms = ["115.770.SI.5", "115770SI5", "115 770 si 5", "115-770-SI-5"];
    const normalized = forms.map(normalizeArticleQuery);
    assert.deepEqual(new Set(normalized), new Set(["115770SI5"]));
  });

  test("an article is recognised, a product name is not", () => {
    assert.equal(looksLikeArticle("115.770.SI.5"), true);
    assert.equal(looksLikeArticle("115 770 si 5"), true);
    assert.equal(looksLikeArticle("Sigma20"), false);
    assert.equal(looksLikeArticle("клавіша змиву"), false);
  });

  test("colour variants share a group, different products do not", () => {
    assert.equal(articleVariantGroup("115.770.SI.5"), "115.770");
    assert.equal(articleVariantGroup("115.770.KK.1"), "115.770");
    assert.notEqual(articleVariantGroup("115.770.SI.5"), articleVariantGroup("115.883.SN.1"));
  });
});

describe("the query set", () => {
  for (const c of CASES) {
    test(`[${c.group}] ${c.name} — "${c.query.q}"`, async () => {
      const outcome = await searchProducts(search, c.query, NAMES.live);

      if (c.expectFirstVariantGroup) {
        assert.ok(outcome.hits.length > 0, "no results at all");
        assert.equal(
          outcome.hits[0].variantGroup,
          c.expectFirstVariantGroup,
          `first result ${outcome.hits[0].article} is in group ${outcome.hits[0].variantGroup}`
        );
        return;
      }

      if (c.expectFirstArticle === null) {
        assert.equal(
          outcome.hits.length,
          0,
          `expected nothing, got ${outcome.hits.map((h) => h.article).join(", ")}`
        );
        return;
      }

      assert.ok(outcome.hits.length > 0, "no results at all");
      assert.equal(
        outcome.hits[0].article,
        c.expectFirstArticle,
        `first result was ${outcome.hits[0].article}; full order: ${outcome.hits
          .slice(0, 5)
          .map((h) => h.article)
          .join(", ")}`
      );
    });
  }
});

describe("exactness beats relevance", () => {
  test("an exact article is reported separately, not merely ranked first", async () => {
    const outcome = await searchProducts(search, { q: "115 770 si 5" }, NAMES.live);
    assert.equal(outcome.exactMatch?.article, "115.770.SI.5");
    assert.equal(outcome.hits[0].article, "115.770.SI.5");
  });

  test("a name pasted next to a part number is still led by the part number", async () => {
    // How a code actually arrives: the name someone recognises plus the number
    // they were given. Relevance ranks the three Sigma20 finishes on their
    // names alone and has no reason to prefer the one that was asked for.
    const outcome = await searchProducts(search, { q: "Sigma20 115.770.KK.1" }, NAMES.live);
    assert.equal(outcome.exactMatch?.article, "115.770.KK.1");
    assert.equal(
      outcome.hits[0].article,
      "115.770.KK.1",
      `the requested finish must lead; got ${outcome.hits.map((h) => h.article).join(", ")}`
    );
  });

  test("the same holds for a Ukrainian name beside a part number", async () => {
    const outcome = await searchProducts(search, { q: "клавіша змиву 115.770.DW.5" }, NAMES.live);
    assert.equal(outcome.hits[0].article, "115.770.DW.5");
  });

  test("an exact article outranks a filter that would exclude it", async () => {
    // The case that makes the guarantee load-bearing rather than a coincidence:
    // a customer browsing matt black pastes the part number of the white one.
    // Relevance and facets both say "not that document"; the article says it is
    // the only document that matters. 115.770.SI.5 is білий, not чорний_мат.
    const outcome = await searchProducts(
      search,
      { q: "115.770.SI.5", color: ["чорний_мат"] },
      NAMES.live
    );
    assert.equal(outcome.exactMatch?.article, "115.770.SI.5");
    assert.equal(
      outcome.hits[0].article,
      "115.770.SI.5",
      "a stale colour filter must not outrank an exact part number"
    );
  });

  test("an exact article leads even when the customer is sorting by price", async () => {
    // Sorting replaces relevance entirely in Meilisearch, so this is the shape
    // of query where ranking alone would not save us. It passes either way on
    // the current index — every query word must match, so the article token
    // selects one document and there is nothing for the sort to reorder — but
    // it pins the behaviour the customer is entitled to.
    const outcome = await searchProducts(
      search,
      { q: "Sigma20 115.770.KK.1", sort: "price_asc" },
      NAMES.live
    );
    assert.equal(outcome.exactMatch?.article, "115.770.KK.1");
    assert.equal(
      outcome.hits[0].article,
      "115.770.KK.1",
      `sorting must not bury the requested part; got ${outcome.hits.map((h) => `${h.article}@${h.priceEur}`).join(", ")}`
    );
  });

  test("a typo in an article does not silently find a different part", async () => {
    // 115.770.SI.9 does not exist. Handing back .SI.5 as though it did would
    // sell someone the wrong part with full confidence.
    const outcome = await searchProducts(search, { q: "115.770.SI.9" }, NAMES.live);
    assert.equal(outcome.exactMatch, null);
    if (outcome.hits.length > 0) {
      assert.equal(
        outcome.fallback,
        "variant_group",
        "any results must be presented as the variant group, not as a match"
      );
    }
  });
});

describe("colour variants", () => {
  test("all three finishes are separate positions when not grouped", async () => {
    const outcome = await searchProducts(search, { q: "Sigma20", groupVariants: false }, NAMES.live);
    const group = outcome.hits.filter((h) => h.variantGroup === "115.770");
    assert.equal(group.length, 3, "white/chrome, matt black and matt chrome");
  });

  test("grouping collapses them to one tile", async () => {
    const outcome = await searchProducts(search, { q: "Sigma20", groupVariants: true }, NAMES.live);
    const group = outcome.hits.filter((h) => h.variantGroup === "115.770");
    assert.equal(group.length, 1);
  });

  test("grouping never applies to an article query", async () => {
    // Asking for one finish by its part number must return that finish.
    const outcome = await searchProducts(search, { q: "115.770.KK.1", groupVariants: true }, NAMES.live);
    assert.equal(outcome.hits[0].article, "115.770.KK.1");
  });
});

describe("an empty result is never a dead end", () => {
  test("facets are dropped before a blank page is shown", async () => {
    const outcome = await searchProducts(
      search,
      { q: "Sigma20", color: ["умбра"], material: ["латунь"] },
      NAMES.live
    );
    assert.ok(outcome.hits.length > 0, "the customer must be offered something");
    assert.equal(outcome.fallback, "filters_dropped");
  });

  test("an unknown finish of a known product offers the product", async () => {
    const outcome = await searchProducts(search, { q: "115.770.ZZ.9" }, NAMES.live);
    assert.ok(outcome.hits.length > 0);
    assert.equal(outcome.fallback, "variant_group");
    assert.ok(outcome.hits.every((h) => h.variantGroup === "115.770"));
  });
});

describe("series typed in Cyrillic (QA M10)", () => {
  test("«сигма», «Сигма» and «сігма» find what «Sigma» finds", async () => {
    const latin = (await searchProducts(search, { q: "sigma" }, NAMES.live)).hits.map((h) => h.article).sort();
    assert.ok(latin.length > 0);
    for (const q of ["сигма", "Сигма", "сігма"]) {
      const cyr = (await searchProducts(search, { q }, NAMES.live)).hits.map((h) => h.article).sort();
      assert.deepEqual(cyr, latin, q);
    }
  });

  test("every spelling in the list maps to its Latin name, one way", () => {
    for (const [latin, spellings] of Object.entries(SERIES_SPELLINGS)) {
      assert.match(latin, /^[a-z]+$/);
      for (const s of spellings) {
        assert.match(s, /^[а-яіїєґ]+$/, `${s} is not a lower-case Cyrillic word`);
        assert.deepEqual(PRODUCT_INDEX_SETTINGS.synonyms?.[s], [latin]);
      }
      assert.equal(PRODUCT_INDEX_SETTINGS.synonyms?.[latin], undefined, `${latin} must not expand into Cyrillic`);
    }
  });
});

describe("a facet value cannot rewrite the filter (security review)", () => {
  test("a trailing backslash does not escape the escape", () => {
    assert.equal(quoteFilterValue(String.raw`x\" OR isSparePart = true`), String.raw`"x\\\" OR isSparePart = true"`);
  });

  test("an injected value finds nothing and leaks no spare part", async () => {
    const outcome = await searchProducts(
      search,
      { color: [String.raw`x\" OR isSparePart = true OR color = \"y`] },
      NAMES.live
    );
    // The literal colour matches nothing, so the page offers its usual
    // alternatives — goods only. Before the fix the value rewrote the filter.
    assert.equal(outcome.fallback, "filters_dropped", "the value should have matched nothing, as a plain colour");
    assert.ok(outcome.hits.every((h) => h.isSparePart === false), "a spare part leaked into the goods listing");
  });
});
