import { createHmac, scryptSync, randomBytes, timingSafeEqual } from "crypto";

export const ADMIN_COOKIE = "geberit_admin";
const SESSION_TTL_MS = 1000 * 60 * 60 * 12; // 12 hours

export type AdminRole = "OWNER" | "EDITOR";

export interface AdminSession {
  uid: number;
  role: AdminRole;
}

function secret(): string {
  return process.env.ADMIN_SESSION_SECRET || "dev-insecure-secret-change-me";
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

/** Create a signed session token: `<base64url(payload)>.<hmac>`. */
export function createSessionToken(session: AdminSession): string {
  const body = { ...session, exp: Date.now() + SESSION_TTL_MS };
  const payload = Buffer.from(JSON.stringify(body)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/** Verify a session token and return its payload, or null if invalid/expired. */
export function readSessionToken(token: string | undefined | null): AdminSession | null {
  if (!token) return null;
  const dot = token.lastIndexOf(".");
  if (dot < 0) return null;
  const payload = token.slice(0, dot);
  const mac = token.slice(dot + 1);
  const expected = sign(payload);
  const macBuf = Buffer.from(mac);
  const expectedBuf = Buffer.from(expected);
  if (macBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(macBuf, expectedBuf)) return null;
  try {
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof body.exp !== "number" || Date.now() > body.exp) return null;
    if (typeof body.uid !== "number" || (body.role !== "OWNER" && body.role !== "EDITOR")) return null;
    return { uid: body.uid, role: body.role };
  } catch {
    return null;
  }
}

/** scrypt password hash, stored as `salt:hash` (both hex). */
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
