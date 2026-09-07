/**
 * Rebuild the search index from the database (B1).
 *
 *   npm run reindex
 *
 * Run after an import, or whenever the index and the catalogue might have
 * drifted apart. Safe at any time: the index is built into a staging index and
 * swapped in, so the storefront keeps serving the previous catalogue until the
 * new one is complete.
 *
 * Exits non-zero when the document count does not match the number of published
 * positions. That equality is the whole contract of this script — an index that
 * silently holds fewer documents than the catalogue is the failure mode this
 * project exists to avoid.
 */

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { makeSearchClient, reindexAll, indexedCount } from "../src/lib/search";

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set.");

  const host = process.env.MEILI_HOST;
  if (!host) throw new Error("MEILI_HOST is not set — nothing to index into.");

  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  const search = makeSearchClient(host, process.env.MEILI_API_KEY);

  try {
    const published = await prisma.product.count({ where: { isPublished: true } });
    const total = await prisma.product.count();
    console.log(`Catalogue: ${total} position(s), ${published} published.`);

    const started = Date.now();
    const result = await reindexAll(prisma, search);
    const seconds = ((Date.now() - started) / 1000).toFixed(1);

    const inIndex = await indexedCount(search);
    console.log(`Indexed ${result.indexed} document(s) in ${seconds}s.`);
    console.log(`Index now holds ${inIndex} document(s).`);

    if (inIndex !== published) {
      console.error(
        `\n✗ Mismatch: ${published} published position(s) but ${inIndex} document(s) in the index.`
      );
      process.exitCode = 1;
      return;
    }
    console.log(`\n✓ Index matches the catalogue: ${inIndex} document(s).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
