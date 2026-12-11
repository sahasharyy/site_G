/**
 * The search half of an import snapshot (D2, contract §9).
 *
 * The contract requires a snapshot to cover "базу і пошуковий індекс разом",
 * with rollback as a single action — otherwise an undone import leaves the
 * storefront and the search results disagreeing, which is worse than either
 * being wrong on its own, because nothing looks broken.
 *
 * **Restoring rebuilds the index from the database rather than replaying stored
 * documents.** A document is a pure function of a published position and the
 * EUR rate, so the database that has just been restored already contains
 * everything the index needs. Storing several thousand documents as JSON inside
 * every snapshot row would multiply the size of the table, and would go stale
 * the moment the document shape changed — a snapshot taken before a field was
 * added would restore an index missing it. Rebuilding cannot drift.
 *
 * What `capture` records is therefore a note for the journal, not the data.
 */

import type { SearchIndexSnapshotter } from "@/lib/import";
import { prisma } from "@/lib/db";

export interface SearchSnapshotNote {
  /** How many documents were live when the snapshot was taken. */
  indexed: number | null;
  capturedAt: string;
  /** Set when the index could not be reached; rollback will say so. */
  unavailable?: string;
}

/**
 * A snapshotter bound to the configured Meilisearch.
 *
 * Built lazily and imported dynamically so that the search client is not pulled
 * into every module that merely mentions an import.
 */
export async function searchSnapshotter(): Promise<SearchIndexSnapshotter> {
  const { searchClient } = await import("@/lib/search/client");
  const { reindexAll, indexedCount } = await import("@/lib/search/sync");

  return {
    async capture(): Promise<SearchSnapshotNote> {
      // Tolerant: search being down should not stop an import from being
      // applied. The catalogue is the system of record; the index is derived
      // and can be rebuilt at any time.
      try {
        const indexed = await indexedCount(searchClient());
        return { indexed, capturedAt: new Date().toISOString() };
      } catch (error) {
        return {
          indexed: null,
          capturedAt: new Date().toISOString(),
          unavailable: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async restore(): Promise<void> {
      // Strict, deliberately. By the time this runs the database has already
      // been put back, so failing here means the two halves disagree — and the
      // operator has to know that rather than be told the rollback succeeded.
      await reindexAll(prisma, searchClient());
    },
  };
}
