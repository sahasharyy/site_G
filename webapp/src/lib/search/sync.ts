/**
 * Keeping the index in step with the database (B1).
 *
 * Two paths, and the difference matters. A **full reindex** follows an import,
 * which can touch every position; it is built into a staging index and swapped
 * in atomically, so the storefront never serves an empty or half-filled index.
 * An **incremental update** follows a manual edit in the admin panel, where
 * reindexing 4 000 documents to change one would be absurd.
 *
 * Only published positions are indexed. Unpublishing removes the document
 * rather than flagging it: a position that must not be visible should not be
 * one forgotten filter away from being visible.
 */

import type { Meilisearch } from "meilisearch";
import type { PrismaClient } from "@/generated/prisma/client";
import { getEurRate } from "../settings";
import { PRODUCTS_INDEX, PRODUCTS_INDEX_STAGING } from "./client";
import { PRODUCT_INDEX_SETTINGS } from "./settings";
import { productDocumentInclude, toProductDocument, type ProductDocument } from "./documents";

/** Documents are sent in batches; one 4 000-document request is a needless spike. */
const BATCH_SIZE = 500;

export interface SyncResult {
  indexed: number;
  removed: number;
}

/**
 * Which index to work on. Defaults to the live pair; tests and one-off
 * rebuilds pass their own so they cannot disturb a running instance.
 */
export interface IndexNames {
  live: string;
  staging: string;
}

const DEFAULT_NAMES: IndexNames = { live: PRODUCTS_INDEX, staging: PRODUCTS_INDEX_STAGING };

/** Load products and their translations, and build documents. */
async function buildDocuments(
  prisma: PrismaClient,
  where: { id?: { in: string[] } } = {},
  now: Date = new Date()
): Promise<ProductDocument[]> {
  const rate = (await getEurRate(prisma)).toString();

  const products = await prisma.product.findMany({
    where: { ...where, isPublished: true },
    include: productDocumentInclude,
    orderBy: { article: "asc" },
  });
  if (products.length === 0) return [];

  // Translations key on the entity's surrogate id, so they are fetched in one
  // query and stitched on rather than joined per product.
  const translations = await prisma.translation.findMany({
    where: { entityType: "PRODUCT", entityId: { in: products.map((p) => p.id) } },
    select: { entityId: true, locale: true, field: true, value: true },
  });
  const byProduct = new Map<string, { locale: string; field: string; value: string }[]>();
  for (const t of translations) {
    const list = byProduct.get(t.entityId) ?? [];
    list.push({ locale: t.locale, field: t.field, value: t.value });
    byProduct.set(t.entityId, list);
  }

  return products.map((p) => toProductDocument({ ...p, translations: byProduct.get(p.id) ?? [] }, rate, now));
}

async function addInBatches(index: ReturnType<Meilisearch["index"]>, docs: ProductDocument[]) {
  for (let i = 0; i < docs.length; i += BATCH_SIZE) {
    await index.addDocuments(docs.slice(i, i + BATCH_SIZE), { primaryKey: "id" }).waitTask();
  }
}

/**
 * Rebuild the whole index from the database and swap it into place.
 *
 * Run after an import. The staging index is configured identically, filled, and
 * then swapped with the live one in a single Meilisearch operation — searches
 * hitting the site during a reindex see the old catalogue, then the new one,
 * and never a gap.
 */
export async function reindexAll(
  prisma: PrismaClient,
  client: Meilisearch,
  now: Date = new Date(),
  names: IndexNames = DEFAULT_NAMES
): Promise<SyncResult> {
  const docs = await buildDocuments(prisma, {}, now);

  const staging = client.index<ProductDocument>(names.staging);
  // Start from empty: a staging index left over from a failed run would
  // otherwise contribute stale documents to the swap.
  await client.createIndex(names.staging, { primaryKey: "id" }).waitTask().catch(() => {});
  await staging.deleteAllDocuments().waitTask();
  await staging.updateSettings(PRODUCT_INDEX_SETTINGS).waitTask();
  await addInBatches(staging, docs);

  // The live index must exist for a swap to be meaningful on a first run.
  await client.createIndex(names.live, { primaryKey: "id" }).waitTask().catch(() => {});
  await client.swapIndexes([{ indexes: [names.live, names.staging], rename: false }]).waitTask();

  // What was live is now in staging; clear it so it holds nothing between runs.
  await client.index(names.staging).deleteAllDocuments().waitTask();

  return { indexed: docs.length, removed: 0 };
}

/**
 * Update the index for specific products after a manual edit.
 *
 * A product that is no longer published — or no longer exists — is removed
 * rather than left behind, which is why this takes ids and works out for itself
 * which of them still belong in the index.
 */
export async function indexProducts(
  prisma: PrismaClient,
  client: Meilisearch,
  productIds: string[],
  now: Date = new Date(),
  names: IndexNames = DEFAULT_NAMES
): Promise<SyncResult> {
  if (productIds.length === 0) return { indexed: 0, removed: 0 };

  const index = client.index<ProductDocument>(names.live);
  await client.createIndex(names.live, { primaryKey: "id" }).waitTask().catch(() => {});

  const docs = await buildDocuments(prisma, { id: { in: productIds } }, now);
  const stillIndexed = new Set(docs.map((d) => d.id));
  const gone = productIds.filter((id) => !stillIndexed.has(id));

  if (docs.length > 0) await addInBatches(index, docs);
  if (gone.length > 0) await index.deleteDocuments(gone).waitTask();

  return { indexed: docs.length, removed: gone.length };
}

/** Remove products from the index outright. */
export async function removeProducts(
  client: Meilisearch,
  productIds: string[],
  names: IndexNames = DEFAULT_NAMES
): Promise<SyncResult> {
  if (productIds.length === 0) return { indexed: 0, removed: 0 };
  await client.index(names.live).deleteDocuments(productIds).waitTask();
  return { indexed: 0, removed: productIds.length };
}

/** How many documents the live index holds. */
export async function indexedCount(
  client: Meilisearch,
  names: IndexNames = DEFAULT_NAMES
): Promise<number> {
  const stats = await client.index(names.live).getStats();
  return stats.numberOfDocuments;
}
