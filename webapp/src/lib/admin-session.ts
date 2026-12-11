/**
 * The server-side session registry (D1).
 *
 * The brief asks for sessions that can be **withdrawn**, and that is the whole
 * reason this file exists. A signed stateless token cannot be: once issued it
 * is valid until it expires, so "log this person out" means "wait up to twelve
 * hours". Here a session is a row, and revoking it is an update that takes
 * effect on the very next request.
 *
 * Everything about a session — who it belongs to, what role they hold, when it
 * lapses — is read from that row rather than carried in the cookie. A role
 * changed in the admin panel therefore applies immediately, instead of when the
 * token the user is still holding happens to expire.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import {
  hashSessionToken,
  newSessionToken,
  SESSION_TTL_MS,
  type AdminRole,
  type AdminSession,
} from "./admin-auth";

export interface SessionContext {
  userAgent?: string | null;
  ip?: string | null;
}

/** Issue a session and return the token the cookie should carry. */
export async function createSession(
  prisma: PrismaClient,
  userId: number,
  context: SessionContext = {}
): Promise<string> {
  const token = newSessionToken();
  await prisma.adminSession.create({
    data: {
      tokenHash: hashSessionToken(token),
      userId,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      // Truncated: a user agent is attacker-controlled text, and this column
      // exists to make a session list readable, not to store a paragraph.
      userAgent: context.userAgent?.slice(0, 300) ?? null,
      ip: context.ip?.slice(0, 64) ?? null,
    },
  });
  return token;
}

/**
 * Resolve a token to a live session, or null.
 *
 * Null covers every way a session can fail to be usable — unknown, revoked,
 * expired, or belonging to a user who has since been deleted — because from the
 * caller's point of view those are one thing: not signed in.
 */
export async function readSession(
  prisma: PrismaClient,
  token: string | undefined | null
): Promise<AdminSession | null> {
  if (!token) return null;

  let tokenHash: string;
  try {
    tokenHash = hashSessionToken(token);
  } catch {
    // No session secret configured. Refusing every session is the only safe
    // answer; startup should already have prevented the server getting here.
    return null;
  }

  const row = await prisma.adminSession.findUnique({
    where: { tokenHash },
    select: {
      revokedAt: true,
      expiresAt: true,
      lastSeenAt: true,
      user: { select: { id: true, role: true } },
    },
  });

  if (!row || !row.user) return null;
  if (row.revokedAt !== null) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;

  // Refresh at most once a minute. Without the guard every request on every
  // admin page would be a write, which is a lot of traffic to record that
  // someone is still where they were a moment ago.
  if (Date.now() - row.lastSeenAt.getTime() > 60_000) {
    await prisma.adminSession
      .update({ where: { tokenHash }, data: { lastSeenAt: new Date() } })
      .catch(() => {
        // A failed touch must not fail the request: it is bookkeeping, and the
        // session is valid either way.
      });
  }

  return { uid: row.user.id, role: row.user.role as AdminRole };
}

/** Withdraw one session — what signing out does. */
export async function revokeSession(prisma: PrismaClient, token: string): Promise<void> {
  let tokenHash: string;
  try {
    tokenHash = hashSessionToken(token);
  } catch {
    return;
  }
  await prisma.adminSession
    .updateMany({ where: { tokenHash, revokedAt: null }, data: { revokedAt: new Date() } })
    .catch(() => {});
}

/**
 * Withdraw every session a user holds.
 *
 * This is what makes a password change or a removed account mean something. It
 * is also the button to press when a laptop goes missing.
 */
export async function revokeAllSessions(prisma: PrismaClient, userId: number): Promise<number> {
  const { count } = await prisma.adminSession.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return count;
}

/** Sessions belonging to a user, newest first — for a "where am I signed in" list. */
export async function listSessions(prisma: PrismaClient, userId: number) {
  return prisma.adminSession.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      tokenHash: true,
      createdAt: true,
      expiresAt: true,
      revokedAt: true,
      lastSeenAt: true,
      userAgent: true,
      ip: true,
    },
  });
}

/**
 * Delete sessions that expired more than `keepDays` ago.
 *
 * Expiry alone already stops a session working; this only keeps the table from
 * growing forever. The grace period leaves recent history readable for the
 * access journal D3 asks for.
 */
export async function pruneExpiredSessions(prisma: PrismaClient, keepDays = 30): Promise<number> {
  const cutoff = new Date(Date.now() - keepDays * 24 * 60 * 60 * 1000);
  const { count } = await prisma.adminSession.deleteMany({
    where: { expiresAt: { lt: cutoff } },
  });
  return count;
}
