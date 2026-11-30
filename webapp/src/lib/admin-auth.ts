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

/**
 * scrypt cost (N). Raised from Node's default 2^14 to 2^16 — four times the
 * work per guess against a stolen database, ~0.17 s and 64 MB per sign-in
 * (the owner's decision after the security review). Stored hashes name their
 * cost: `scrypt:<N>:<salt>:<hash>`. The old form `<salt>:<hash>` is 2^14 and
 * is replaced at the next successful sign-in (see needsRehash).
 */
export const SCRYPT_N = 2 ** 16;
const LEGACY_N = 2 ** 14;
const scryptOptions = (N: number) => ({ N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64, scryptOptions(SCRYPT_N)).toString("hex");
  return `scrypt:${SCRYPT_N}:${salt}:${hash}`;
}

function parseHash(stored: string): { N: number; salt: string; hash: Buffer } | null {
  const parts = stored.split(":");
  if (parts.length === 2 && parts[0] && parts[1]) return { N: LEGACY_N, salt: parts[0], hash: Buffer.from(parts[1], "hex") };
  if (parts.length === 4 && parts[0] === "scrypt" && (Number(parts[1]) === SCRYPT_N || Number(parts[1]) === LEGACY_N)) {
    return { N: Number(parts[1]), salt: parts[2], hash: Buffer.from(parts[3], "hex") };
  }
  return null;
}

/**
 * Check a password. The same work is done whatever is stored — one scrypt at
 * the old cost and one at the new — so a sign-in takes as long for an account
 * hashed at either cost as for no account at all, and the time of an answer
 * does not tell which usernames exist.
 */
export function verifyPassword(password: string, stored: string): boolean {
  const parsed = parseHash(stored);
  const real = parsed?.N ?? SCRYPT_N;
  const other = real === SCRYPT_N ? LEGACY_N : SCRYPT_N;
  const computed = scryptSync(password, parsed?.salt ?? "0".repeat(32), 64, scryptOptions(real));
  scryptSync(password, "0".repeat(32), 64, scryptOptions(other)); // the equalising half
  if (!parsed || computed.length !== parsed.hash.length) return false;
  return timingSafeEqual(computed, parsed.hash);
}

/** A hash at a cost other than the current one: replace it at the next sign-in. */
export function needsRehash(stored: string): boolean {
  return parseHash(stored)?.N !== SCRYPT_N;
}
