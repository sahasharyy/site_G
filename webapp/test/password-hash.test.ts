import { test } from "node:test";
import assert from "node:assert/strict";
import { scryptSync, randomBytes } from "node:crypto";
import { hashPassword, needsRehash, verifyPassword, SCRYPT_N } from "../src/lib/admin-auth";

const legacyHash = (pw: string) => {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(pw, salt, 64).toString("hex")}`;
};

test("new hashes carry their cost, 2^16", () => {
  assert.equal(SCRYPT_N, 65536);
  assert.match(hashPassword("a-password-12"), /^scrypt:65536:[0-9a-f]{32}:[0-9a-f]{128}$/);
});

test("old hashes still verify, and are marked for replacement; new ones are not", () => {
  const old = legacyHash("old-password-12");
  assert.equal(verifyPassword("old-password-12", old), true);
  assert.equal(verifyPassword("wrong-password", old), false);
  assert.equal(needsRehash(old), true);
  const fresh = hashPassword("new-password-12");
  assert.equal(verifyPassword("new-password-12", fresh), true);
  assert.equal(verifyPassword("new-password-13", fresh), false);
  assert.equal(needsRehash(fresh), false);
});

test("garbage never verifies", () => {
  for (const s of ["", "x", "scrypt:999:aa:bb", "a:b:c"]) assert.equal(verifyPassword("anything", s), false, s);
});

test("the time of an answer does not tell old hash, new hash and no account apart", () => {
  const old = legacyHash("pw-123456789");
  const fresh = hashPassword("pw-123456789");
  const none = `scrypt:65536:${"0".repeat(32)}:${"0".repeat(128)}`;
  const median = (s: string) => {
    const t = [0, 1, 2].map(() => { const a = performance.now(); verifyPassword("wrong-guess-x", s); return performance.now() - a; });
    return t.sort((x, y) => x - y)[1];
  };
  const [a, b, c] = [median(old), median(fresh), median(none)];
  // Without the equalising half an old hash answers in about a third of the time.
  assert.ok(Math.min(a, b, c) / Math.max(a, b, c) > 0.6, `old ${a.toFixed(0)} / new ${b.toFixed(0)} / none ${c.toFixed(0)} ms`);
});
