/**
 * The admin session registry (D1).
 *
 * The point of the registry is that a session can be **withdrawn**, so most of
 * what is checked here is the ways a session stops working: revoked, expired,
 * unknown, or belonging to a user who is gone. Against a real database, because
 * every one of those is a query and a mock would only assert that I wrote the
 * query I wrote.
 */

import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createTestDatabase, type TestDatabase } from "./helpers/test-db";
import {
  createSession,
  readSession,
  revokeSession,
  revokeAllSessions,
  listSessions,
  pruneExpiredSessions,
} from "../src/lib/admin-session";
import {
  hashPassword,
  hashSessionToken,
  newSessionToken,
  requireSessionSecret,
  SESSION_TTL_MS,
} from "../src/lib/admin-auth";

let db: TestDatabase;
let userId: number;

before(async () => {
  db = await createTestDatabase("geberit_test_admin_session");
});

after(async () => {
  await db.drop();
});

beforeEach(async () => {
  await db.prisma.adminSession.deleteMany();
  await db.prisma.adminUser.deleteMany();
  const user = await db.prisma.adminUser.create({
    data: { username: "owner", passwordHash: hashPassword("correct horse"), role: "OWNER" },
  });
  userId = user.id;
});

describe("the session secret", () => {
  test("there is no fallback — the code refuses rather than inventing one", () => {
    const saved = process.env.ADMIN_SESSION_SECRET;
    try {
      delete process.env.ADMIN_SESSION_SECRET;
      assert.throws(() => requireSessionSecret(), /ADMIN_SESSION_SECRET is not set/);
      process.env.ADMIN_SESSION_SECRET = "   ";
      assert.throws(() => requireSessionSecret(), /ADMIN_SESSION_SECRET is not set/);
    } finally {
      if (saved === undefined) delete process.env.ADMIN_SESSION_SECRET;
      else process.env.ADMIN_SESSION_SECRET = saved;
    }
  });

  test("the token itself is never stored — only a keyed hash of it", async () => {
    const token = await createSession(db.prisma, userId);
    const rows = await db.prisma.adminSession.findMany();
    assert.equal(rows.length, 1);
    // Read access to this table must not hand anyone a working session.
    assert.notEqual(rows[0].tokenHash, token);
    assert.equal(rows[0].tokenHash, hashSessionToken(token));
  });

  test("a different secret cannot resolve a session issued under this one", async () => {
    const token = await createSession(db.prisma, userId);
    const saved = process.env.ADMIN_SESSION_SECRET;
    try {
      process.env.ADMIN_SESSION_SECRET = "a-completely-different-secret";
      assert.equal(await readSession(db.prisma, token), null);
    } finally {
      process.env.ADMIN_SESSION_SECRET = saved;
    }
  });
});

describe("a session's life", () => {
  test("a fresh session resolves to its user and role", async () => {
    const token = await createSession(db.prisma, userId);
    const session = await readSession(db.prisma, token);
    assert.deepEqual(session, { uid: userId, role: "OWNER" });
  });

  test("the role comes from the row, so a change applies at once", async () => {
    const token = await createSession(db.prisma, userId);
    await db.prisma.adminUser.update({ where: { id: userId }, data: { role: "EDITOR" } });
    // No new sign-in, no new token: the same cookie now carries less authority.
    assert.equal((await readSession(db.prisma, token))?.role, "EDITOR");
  });

  test("an unknown or malformed token is simply not a session", async () => {
    assert.equal(await readSession(db.prisma, undefined), null);
    assert.equal(await readSession(db.prisma, ""), null);
    assert.equal(await readSession(db.prisma, "not-a-real-token"), null);
    assert.equal(await readSession(db.prisma, newSessionToken()), null);
  });

  test("two sessions are independent — signing out here is not signing out there", async () => {
    const laptop = await createSession(db.prisma, userId);
    const phone = await createSession(db.prisma, userId);
    await revokeSession(db.prisma, laptop);
    assert.equal(await readSession(db.prisma, laptop), null);
    assert.ok(await readSession(db.prisma, phone));
  });
});

describe("withdrawing a session", () => {
  test("a revoked session stops working immediately", async () => {
    const token = await createSession(db.prisma, userId);
    assert.ok(await readSession(db.prisma, token), "should start valid");
    await revokeSession(db.prisma, token);
    // Immediately: no expiry to wait for, no cache to clear.
    assert.equal(await readSession(db.prisma, token), null);
  });

  test("revoking every session logs a person out everywhere at once", async () => {
    const a = await createSession(db.prisma, userId);
    const b = await createSession(db.prisma, userId);
    const c = await createSession(db.prisma, userId);
    const count = await revokeAllSessions(db.prisma, userId);
    assert.equal(count, 3);
    for (const t of [a, b, c]) assert.equal(await readSession(db.prisma, t), null);
  });

  test("a revoked session is kept, not deleted, so the record survives", async () => {
    const token = await createSession(db.prisma, userId);
    await revokeSession(db.prisma, token);
    const rows = await listSessions(db.prisma, userId);
    assert.equal(rows.length, 1, "the row should still be there");
    assert.ok(rows[0].revokedAt instanceof Date);
  });

  test("revoking twice is harmless and does not move the timestamp", async () => {
    const token = await createSession(db.prisma, userId);
    await revokeSession(db.prisma, token);
    const first = (await listSessions(db.prisma, userId))[0].revokedAt;
    await revokeSession(db.prisma, token);
    const second = (await listSessions(db.prisma, userId))[0].revokedAt;
    assert.deepEqual(first, second);
  });

  test("deleting the account takes its sessions with it", async () => {
    const token = await createSession(db.prisma, userId);
    await db.prisma.adminUser.delete({ where: { id: userId } });
    assert.equal(await readSession(db.prisma, token), null);
    assert.equal(await db.prisma.adminSession.count(), 0);
  });
});

describe("expiry", () => {
  test("a session past its expiry is not valid", async () => {
    const token = await createSession(db.prisma, userId);
    await db.prisma.adminSession.update({
      where: { tokenHash: hashSessionToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal(await readSession(db.prisma, token), null);
  });

  test("a session is issued with the stated lifetime", async () => {
    const token = await createSession(db.prisma, userId);
    const row = await db.prisma.adminSession.findUniqueOrThrow({
      where: { tokenHash: hashSessionToken(token) },
    });
    const ttl = row.expiresAt.getTime() - row.createdAt.getTime();
    // Allowing a second of slack between the two timestamps being taken.
    assert.ok(Math.abs(ttl - SESSION_TTL_MS) < 1000, `ttl was ${ttl}`);
  });

  test("pruning removes long-expired rows and leaves live ones alone", async () => {
    const live = await createSession(db.prisma, userId);
    const stale = await createSession(db.prisma, userId);
    await db.prisma.adminSession.update({
      where: { tokenHash: hashSessionToken(stale) },
      data: { expiresAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000) },
    });

    const removed = await pruneExpiredSessions(db.prisma, 30);
    assert.equal(removed, 1);
    assert.ok(await readSession(db.prisma, live), "the live session was pruned");
  });

  test("a recently expired session is kept, so the record is not lost at once", async () => {
    const token = await createSession(db.prisma, userId);
    await db.prisma.adminSession.update({
      where: { tokenHash: hashSessionToken(token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal(await pruneExpiredSessions(db.prisma, 30), 0);
    assert.equal(await db.prisma.adminSession.count(), 1);
  });
});

describe("what a session records", () => {
  test("where it was opened from, for a list a person can review", async () => {
    await createSession(db.prisma, userId, { userAgent: "Firefox/1.0", ip: "198.51.100.7" });
    const [row] = await listSessions(db.prisma, userId);
    assert.equal(row.userAgent, "Firefox/1.0");
    assert.equal(row.ip, "198.51.100.7");
  });

  test("an absurd user agent is truncated rather than stored whole", async () => {
    // Attacker-controlled text: this column is for legibility, not for essays.
    await createSession(db.prisma, userId, { userAgent: "x".repeat(5000), ip: null });
    const [row] = await listSessions(db.prisma, userId);
    assert.ok((row.userAgent?.length ?? 0) <= 300, `stored ${row.userAgent?.length} characters`);
  });
});
