/**
 * Load the test catalogue into whatever DATABASE_URL points at.
 *
 * The end-to-end suites need a catalogue: products to list, a category tree to
 * walk, translations to fall back from, media to render. That state must be
 * reproducible from the repository alone — a suite that only passes against
 * whichever database a developer happens to have is not a check.
 *
 *   npm run load:fixtures && npm run reindex
 *
 * The files go through the real import gateway rather than straight into the
 * tables, so this also exercises the path it sets up.
 *
 * Not a seed. `prisma/seed.ts` deliberately carries no catalogue, because
 * inventing articles would put strings in a production database that no
 * manufacturer ever printed. These are test fixtures and belong to the tests.
 */

import { readFileSync } from "node:fs";
import { prisma } from "@/lib/db";
import { applyImport, validateImport, NO_SEARCH_INDEX, type ImportKind } from "@/lib/import";
import { setEurRate } from "@/lib/settings";

const FILES: { kind: ImportKind; file: string }[] = [
  // Order matters: everything else references an article.
  { kind: "products", file: "products_valid.csv" },
  { kind: "categories", file: "categories.csv" },
  { kind: "attributes", file: "attributes_valid.csv" },
  { kind: "media", file: "media.csv" },
  { kind: "translations", file: "translations.csv" },
];

async function main() {
  await setEurRate(prisma, "45.00", "load:fixtures");

  for (const { kind, file } of FILES) {
    const bytes = readFileSync(`test/fixtures/${file}`);
    const knownArticles = (await prisma.product.findMany({ select: { article: true } })).map((p) => p.article);
    const result = validateImport(kind, bytes, { knownArticles });
    if (result.verdict === "rejected") {
      console.error(`${file}: rejected`);
      for (const issue of result.issues.slice(0, 10)) {
        console.error(`  L${issue.level} ${issue.row ?? ""} ${issue.column ?? ""} ${issue.message}`);
      }
      throw new Error(`${file} did not validate`);
    }
    await applyImport(prisma, result, {
      fileName: file,
      confirmedBy: "load:fixtures",
      search: NO_SEARCH_INDEX,
      timeoutMs: 120_000,
    });
    console.log(`${file}: ${result.rowsAccepted}/${result.rowsTotal} rows`);
  }

  // Published by hand, as the contract requires: an import may clear the flag
  // and may never set it, so a fixture load has to do it explicitly.
  const { count } = await prisma.product.updateMany({ data: { isPublished: true } });
  console.log(`published: ${count}`);
  console.log("\nLoaded. Run `npm run reindex` to build the search index.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
