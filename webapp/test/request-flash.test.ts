import { test } from "node:test";
import assert from "node:assert/strict";
import { holdValues, takeValues } from "../src/lib/cart/flash";

test("values are handed out once", () => {
  const token = holdValues({ name: "Тарас" });
  assert.deepEqual(takeValues(token), { name: "Тарас" });
  assert.equal(takeValues(token), undefined, "a second read returned the values again");
});

test("values expire after a minute", () => {
  const now = Date.now();
  const token = holdValues({ name: "Тарас" }, now);
  assert.equal(takeValues(token, now + 61_000), undefined);
});

test("tokens are unguessable and distinct", () => {
  const tokens = new Set(Array.from({ length: 200 }, () => holdValues({ x: "1" })));
  assert.equal(tokens.size, 200);
  for (const t of tokens) assert.match(t, /^[A-Za-z0-9_-]{24}$/);
  assert.equal(takeValues("not-a-token"), undefined);
});

test("size is no longer a limit: a 2 000-character Ukrainian comment survives", () => {
  const comment = "ж".repeat(2000);
  assert.equal(takeValues(holdValues({ comment }))?.comment, comment);
});
