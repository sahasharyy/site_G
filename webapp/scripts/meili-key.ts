/**
 * Create the application's own Meilisearch key (security review).
 *
 *   MEILI_HOST=… MEILI_MASTER_KEY=… npm run meili:key
 *
 * The app needs a dozen actions and nothing else. Run with the master key,
 * this creates (or finds) a key limited to exactly those and prints it: put
 * it in MEILI_API_KEY, and keep the master key with the search service alone.
 * A leaked app key can read and rewrite the catalogue; it cannot create or
 * list keys, take dumps or snapshots — it cannot take over the service.
 *
 * Indexes are "*", not the two the app uses: the atomic swap a reindex ends
 * with is a task with no index, which Meilisearch shows only to keys on "*",
 * and without seeing it a reindex cannot know it finished. The instance is
 * the app's own, so "*" covers nothing else.
 */
import { Meilisearch } from "meilisearch";

const NAME = "geberit-app";

/** Every call the app makes — sync.ts, query.ts, the import snapshotter. */
export const APP_KEY_ACTIONS = [
  "search",
  "documents.add",
  "documents.get",
  "documents.delete",
  "indexes.create",
  "indexes.get",
  "indexes.update",
  "indexes.swap",
  "settings.get",
  "settings.update",
  "stats.get",
  "tasks.get",
];

async function main(): Promise<void> {
  const host = process.env.MEILI_HOST;
  const master = process.env.MEILI_MASTER_KEY;
  if (!host || !master) throw new Error("Set MEILI_HOST and MEILI_MASTER_KEY.");
  const client = new Meilisearch({ host, apiKey: master });

  const existing = (await client.getKeys({ limit: 1000 })).results.find((k) => k.name === NAME);
  const key =
    existing ??
    (await client.createKey({
      name: NAME,
      description: "The storefront and admin panel: catalogue actions only, no key management.",
      actions: APP_KEY_ACTIONS as never,
      indexes: ["*"],
      expiresAt: null,
    }));

  console.log(existing ? `Key "${NAME}" already exists.` : `Created key "${NAME}".`);
  console.log(`  indexes: ${key.indexes.join(", ")}`);
  console.log(`  actions: ${key.actions.join(", ")}`);
  console.log(`\nMEILI_API_KEY="${key.key}"`);
}

// Run as a script, not when a test imports APP_KEY_ACTIONS.
if (process.argv[1]?.endsWith("meili-key.ts")) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}
