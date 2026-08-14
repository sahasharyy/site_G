/**
 * Snapshots and rollback (contract §9, "Оборотність").
 *
 * A snapshot is taken immediately before an import is applied, and it covers
 * the database **and the search index together**. Rolling one back without the
 * other leaves the storefront and the search results disagreeing — the site
 * shows one catalogue and the search box another — which is worse than the bad
 * import it was meant to undo. Rollback is therefore a single action.
 *
 * The index side is an interface with a no-op default. Meilisearch does not
 * exist until B1, but the seam is here from the start so that rollback does not
 * have to be redesigned once it does.
 */

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ImportKind } from "./types";

/** Prisma client or an interactive transaction — both satisfy the writes here. */
export type Db = PrismaClient | Prisma.TransactionClient;

/**
 * The search index's half of a snapshot.
 *
 * B1 supplies a Meilisearch-backed implementation. Until then the no-op below
 * records nothing and restores nothing, which is correct: there is no index to
 * fall out of step with.
 */
export interface SearchIndexSnapshotter {
  capture(): Promise<unknown | null>;
  restore(state: unknown | null): Promise<void>;
}

export const NO_SEARCH_INDEX: SearchIndexSnapshotter = {
  async capture() {
    return null;
  },
  async restore() {
    /* nothing to restore until B1 */
  },
};

/**
 * Tables an import of the given kind may write, and therefore the tables its
 * snapshot has to carry. Snapshotting less would make rollback lossy;
 * snapshotting everything would make it enormous.
 */
const TABLES_TOUCHED: Record<ImportKind, readonly string[]> = {
  products: ["product", "stock"],
  categories: ["product", "category"],
  attributes: ["attribute"],
  media: ["media"],
  translations: ["translation"],
  price_overrides: ["priceOverride"],
};

export interface SnapshotState {
  product?: unknown[];
  stock?: unknown[];
  category?: unknown[];
  attribute?: unknown[];
  media?: unknown[];
  translation?: unknown[];
  priceOverride?: unknown[];
}

async function readTables(db: Db, tables: readonly string[]): Promise<SnapshotState> {
  const state: SnapshotState = {};
  for (const t of tables) {
    // Ordered by id so a snapshot of unchanged data is byte-identical, which
    // makes "the state after rollback equals the state before" checkable.
    const rows = await (db as unknown as Record<string, { findMany: (a: unknown) => Promise<unknown[]> }>)[t].findMany({
      orderBy: { id: "asc" },
    });
    (state as Record<string, unknown[]>)[t] = rows;
  }
  return state;
}

/**
 * Capture the state an import is about to modify and persist it as an
 * ImportSnapshot row. Returns the snapshot id.
 */
export async function createSnapshot(
  db: Db,
  kind: ImportKind,
  opts: { createdBy?: string; search?: SearchIndexSnapshotter } = {}
): Promise<string> {
  const search = opts.search ?? NO_SEARCH_INDEX;
  const dbState = await readTables(db, TABLES_TOUCHED[kind]);
  const searchState = await search.capture();

  const snapshot = await db.importSnapshot.create({
    data: {
      kind: kind.toUpperCase() as never,
      createdBy: opts.createdBy ?? null,
      dbState: dbState as never,
      ...(searchState === null ? {} : { searchState: searchState as never }),
    },
    select: { id: true },
  });
  return snapshot.id;
}

/**
 * Restore a snapshot: database and search index, in one action.
 *
 * Rows are deleted and re-created rather than diffed. On a 4 000-position
 * catalogue that is cheap, and it removes an entire class of bug in which a
 * clever diff misses a row and leaves the rollback partial.
 */
export async function restoreSnapshot(
  db: Db,
  snapshotId: string,
  opts: { restoredBy?: string; search?: SearchIndexSnapshotter } = {}
): Promise<void> {
  const search = opts.search ?? NO_SEARCH_INDEX;
  const snapshot = await db.importSnapshot.findUnique({ where: { id: snapshotId } });
  if (!snapshot) throw new Error(`Snapshot ${snapshotId} does not exist`);

  const state = snapshot.dbState as SnapshotState;
  const tables = TABLES_TOUCHED[snapshot.kind.toLowerCase() as ImportKind];

  // Children first, so foreign keys never block a delete.
  const DELETE_ORDER = ["stock", "attribute", "media", "translation", "priceOverride", "product", "category"];
  for (const t of DELETE_ORDER) {
    if (!tables.includes(t)) continue;
    await (db as unknown as Record<string, { deleteMany: (a?: unknown) => Promise<unknown> }>)[t].deleteMany({});
  }

  // Parents first on the way back in. Categories before products because a
  // product references its category; products before everything hanging off one.
  const CREATE_ORDER = ["category", "product", "stock", "attribute", "media", "translation", "priceOverride"];
  for (const t of CREATE_ORDER) {
    const rows = (state as Record<string, unknown[] | undefined>)[t];
    if (!rows || rows.length === 0) continue;
    await (db as unknown as Record<string, { createMany: (a: unknown) => Promise<unknown> }>)[t].createMany({
      data: rows,
    });
  }

  await search.restore(snapshot.searchState ?? null);

  await db.importSnapshot.update({
    where: { id: snapshotId },
    data: { restoredAt: new Date(), restoredBy: opts.restoredBy ?? null },
  });
}
