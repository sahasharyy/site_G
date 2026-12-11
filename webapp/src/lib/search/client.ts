/**
 * Meilisearch connection (roadmap §7.1).
 *
 * Chosen over Elasticsearch deliberately: typo tolerance and facets without the
 * operational weight, on a catalogue of 4 000 positions maintained by one
 * person. The bottleneck on this project is that person's time.
 */

import { Meilisearch } from "meilisearch";

/** The live index the storefront queries. */
export const PRODUCTS_INDEX = "products";

/**
 * Where a full reindex is built before being swapped into place. Building into
 * the live index would leave a window in which the site has no search results.
 */
export const PRODUCTS_INDEX_STAGING = "products_staging";

let cached: Meilisearch | undefined;

export function searchClient(): Meilisearch {
  if (cached) return cached;

  const host = process.env.MEILI_HOST;
  if (!host) {
    throw new Error("MEILI_HOST is not set — the search index cannot be reached.");
  }
  // The API key is optional only because a local Meilisearch may run without
  // one. Any deployment that is reachable from outside must set it.
  cached = new Meilisearch({ host, apiKey: process.env.MEILI_API_KEY });
  return cached;
}

/** For tests and scripts that need to point at a specific instance. */
export function makeSearchClient(host: string, apiKey?: string): Meilisearch {
  return new Meilisearch({ host, apiKey });
}
