import { test } from "node:test";
import assert from "node:assert/strict";
import { meiliKeyProblem } from "../src/lib/search/key-check";
import { APP_KEY_ACTIONS } from "../scripts/meili-key";

const answering = (status: number) => (async () => new Response("{}", { status })) as unknown as typeof fetch;

test("a key that may list keys is reported; a refused one is right", async () => {
  assert.match((await meiliKeyProblem("http://search:7700", "k", answering(200)))!, /npm run meili:key/);
  assert.equal(await meiliKeyProblem("http://search:7700", "k", answering(403)), null);
});

test("an unreachable search service is not this check's business", async () => {
  const down = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
  assert.equal(await meiliKeyProblem("http://search:7700", "k", down), null);
  assert.equal(await meiliKeyProblem(undefined, "k"), null);
});

test("the app key grants catalogue actions and nothing that manages the service", () => {
  for (const a of APP_KEY_ACTIONS) assert.doesNotMatch(a, /^(keys|dumps|snapshots|\*)/, a);
  for (const needed of ["search", "documents.add", "indexes.swap", "settings.update", "tasks.get"]) assert.ok(APP_KEY_ACTIONS.includes(needed), needed);
});
