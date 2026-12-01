import { NextResponse } from "next/server";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/db";
import { ADMIN_COOKIE, SESSION_TTL_MS, hashPassword, needsRehash, verifyPassword } from "@/lib/admin-auth";
import { createSession } from "@/lib/admin-session";
import { clientIp, limitKey, loginFailed, loginLimiter, loginSucceeded } from "@/lib/rate-limit";

/**
 * Signing in (D1).
 *
 * Three things this route deliberately does not do:
 *
 *   - **It invents no credentials.** The previous version fell back to
 *     `ADMIN_PASSWORD || "geberit-admin"` and would create an OWNER account
 *     from it — a default password, written in the repository, that worked
 *     against any database with no admins in it yet. Bootstrapping is the
 *     seed's job, where it is an explicit act with a password the operator
 *     chose.
 *   - **It does not say which half was wrong.** "No such user" and "wrong
 *     password" are one answer, so this cannot be used to find out who has an
 *     account.
 *   - **It does not let the attempt be free.** Ten failures from one address
 *     inside the window and it stops answering — and signing in to another
 *     account in between does not wipe them.
 */

export async function POST(request: Request) {
  const ip = clientIp(await headers());
  // Counted per subscriber: an IPv6 caller per /64 (see limitKey).
  const key = limitKey(ip);

  // Checked before the body is read or a password is hashed: a caller who is
  // being refused should not get scrypt run on their behalf ten times a second.
  const limit = loginLimiter.check(key);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "too_many_attempts" },
      {
        status: 429,
        headers: { "Retry-After": String(Math.ceil((limit.resetAt - Date.now()) / 1000)) },
      }
    );
  }

  let body: { username?: unknown; password?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const username = String(body.username ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");

  const user = username ? await prisma.adminUser.findUnique({ where: { username } }) : null;

  // One answer for both failure modes, and the same work done either way: with
  // no user, verify against a throwaway hash so that a missing account does not
  // answer measurably faster than a wrong password.
  const ok = user
    ? verifyPassword(password, user.passwordHash)
    : (verifyPassword(password, DUMMY_HASH), false);

  if (!user || !ok) {
    loginFailed(key, username);
    return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
  }

  // Forgives this account's own mistakes from this address — not the
  // address's other failures, which once let an account holder guess another
  // account's password without limit (see loginSucceeded).
  loginSucceeded(key, username);

  // A hash made at the old, cheaper cost is replaced now that the password is
  // known — the only moment it can be, since it is never stored.
  if (needsRehash(user.passwordHash)) {
    await prisma.adminUser.update({ where: { id: user.id }, data: { passwordHash: hashPassword(password) } });
  }

  const requestHeaders = await headers();
  const token = await createSession(prisma, user.id, {
    userAgent: requestHeaders.get("user-agent"),
    ip,
  });

  const store = await cookies();
  store.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_MS / 1000,
  });
  return NextResponse.json({ ok: true, role: user.role });
}

/**
 * A real scrypt hash of a value nobody knows, used only to spend the same time
 * on a username that does not exist as on one that does.
 */
const DUMMY_HASH = `scrypt:65536:${"0".repeat(32)}:${"0".repeat(128)}`;
