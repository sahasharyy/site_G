/**
 * Admin authentication primitives (D1).
 *
 * Two rules from CLAUDE.md, "Інваріанти безпеки", are enforced here rather than
 * remembered:
 *
 *   - **There is no fallback secret.** `ADMIN_SESSION_SECRET` has no default in
 *     code. A hardcoded development secret is a production secret the day
 *     someone forgets to set the variable, and it is in the repository for
 *     anyone to read. `requireSessionSecret()` throws, and `instrumentation.ts`
 *     calls it at startup so the failure is a refusal to boot rather than a
 *     surprise on the first login.
 *   - **There is no default password.** Nothing in this file or the login route
 *     invents credentials.
 *
 * Sessions themselves are a database row (see `src/lib/admin-session.ts`); what
 * lives here is the cryptography they are built from.
 */

import { createHmac, scryptSync, randomBytes, timingSafeEqual } from "crypto";

export const ADMIN_COOKIE = "geberit_admin";

/** Twelve hours: a working day, after which signing in again is not a hardship. */
export const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export type AdminRole = "OWNER" | "EDITOR";

export interface AdminSession {
  uid: number;
  role: AdminRole;
}

/**
 * The signing secret, or a refusal.
 *
 * Deliberately not `process.env.X || "something"`. The `||` is what turns a
 * missing variable into a silently insecure deployment, and it is exactly what
 * this project's brief forbids.
 */
export function requireSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.trim() === "") {
    throw new Error(
      "ADMIN_SESSION_SECRET is not set. The admin panel cannot run without it, " +
        "and there is deliberately no fallback value in the code. Generate one with:\n" +
        '  node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
    );
  }
  return secret;
}

/**
 * A new session token: 32 random bytes, which is the entire secret.
 *
 * The token carries no claims at all — not the user id, not the role, not an
 * expiry. Everything about a session is read from its row, so changing a role
 * or withdrawing a session takes effect on the next request instead of when the
 * last issued token happens to lapse.
 */
export function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * What gets stored for a token: an HMAC of it, keyed with the session secret.
 *
 * Not the token, so that read access to the database does not hand over working
 * sessions; and keyed rather than a plain hash, so that a database dump on its
 * own is not enough to build a lookup table either.
 */
export function hashSessionToken(token: string): string {
  return createHmac("sha256", requireSessionSecret()).update(token).digest("hex");
}

/** scrypt password hash, stored as `salt:hash` (both hex). */
/**
 * Admin passwords: at least this long (QA — it was 6). An admin account can
 * change the price of everything and erase customers' personal data; the
 * login limiter slows guessing per address, not per account, so the length
 * is what holds against guessing from many addresses.
 */
export const MIN_PASSWORD_LENGTH = 12;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const computed = scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hash, "hex");
  if (computed.length !== storedBuf.length) return false;
  return timingSafeEqual(computed, storedBuf);
}
