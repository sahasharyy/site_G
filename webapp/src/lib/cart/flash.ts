/**
 * Carrying form errors across a redirect (C5).
 *
 * The request form posts, and on a validation failure the customer has to get
 * their form back with the mistakes marked and **everything they typed still in
 * it**. With JavaScript that is state in a component; without it, the browser
 * has already navigated away, so the values have to travel somehow.
 *
 * Not in the query string: that would put a name, a phone number and a delivery
 * address into the address bar, the browser history, the referer header and
 * every access log between here and the customer.
 *
 * Not in the cookie either, any more. The cookie carries the errors and an
 * opaque token; the values wait here on the server, for a minute, and are
 * handed out once. They used to ride in the cookie, which a browser drops over
 * ~4 KB — so a comment of 1 500 Ukrainian characters (2 000 are allowed) plus
 * one typo elsewhere came back as an empty form: name, phone, address and the
 * comment all gone (found in QA). Server-side there is no size to outgrow, and
 * personal data no longer makes the round trip at all.
 *
 * The store is this process's memory, like the rate limiter's. With more than
 * one instance behind a balancer, or across a restart, a lookup can miss: the
 * errors still show (they are in the cookie) and the values are lost — what
 * every oversized form got before.
 *
 * Read once, and the clearing happens in `src/proxy.ts`, not here: Next does
 * not allow a cookie to be set or deleted while a Server Component renders —
 * the response headers are already on their way — so a page cannot consume its
 * own flash. The proxy strips the cookie and hands the value to the page in a
 * request header instead, which is the same read-once behaviour done where the
 * response can still be changed.
 */

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { cookies } from "next/headers";
import type { FieldErrors } from "./request-form";

export const FLASH_COOKIE = "request_flash";

/** How the proxy passes the value through to the page. */
export const FLASH_HEADER = "x-request-flash";

export interface Flash {
  errors: FieldErrors;
  /** What the customer typed, so the form can be handed back filled in. */
  values?: Record<string, string>;
}

/** What the cookie itself carries: the errors, and where the values wait. */
interface FlashCookie {
  errors: FieldErrors;
  token?: string;
}

const TTL_MS = 60_000;
/**
 * A ceiling, so a flood of failed submissions cannot grow the store without
 * end. With each field capped at twice its limit (request-action.ts), an
 * entry is at most ~12 KB: about 12 MB at the ceiling.
 */
const MAX_ENTRIES = 1_000;

interface Held {
  values: Record<string, string>;
  expires: number;
}

// On globalThis, not module scope: the action that stores and the page that
// reads are separate bundles, and must see one map.
const store: Map<string, Held> = ((globalThis as unknown as { __requestFlash?: Map<string, Held> }).__requestFlash ??=
  new Map());

/** Keep the values; returns the token that fetches them once. */
export function holdValues(values: Record<string, string>, now = Date.now()): string {
  for (const [token, held] of store) {
    if (held.expires <= now) store.delete(token);
  }
  while (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value as string);
  const token = randomBytes(18).toString("base64url");
  store.set(token, { values, expires: now + TTL_MS });
  return token;
}

/** The values for a token, once; nothing if unknown, used or expired. */
export function takeValues(token: string, now = Date.now()): Record<string, string> | undefined {
  const held = store.get(token);
  store.delete(token);
  return held && held.expires > now ? held.values : undefined;
}

/**
 * Base64 so the value is ASCII. It travels as an HTTP header, and these forms
 * are full of Ukrainian text, which a header value cannot carry raw.
 */
function encode(flash: FlashCookie): string {
  return Buffer.from(JSON.stringify(flash), "utf8").toString("base64");
}

function decode(raw: string): FlashCookie | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as FlashCookie;
    return parsed && typeof parsed === "object" && parsed.errors ? parsed : null;
  } catch {
    return null;
  }
}

/** Called from a Server Action, which is where a cookie may be written. */
export async function setFlash(flash: Flash): Promise<void> {
  const jar = await cookies();
  const hasValues = flash.values && Object.keys(flash.values).length > 0;
  const payload = encode({ errors: flash.errors, token: hasValues ? holdValues(flash.values!) : undefined });

  jar.set(FLASH_COOKIE, payload, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    // Long enough to survive the redirect, short enough that a stale error
    // cannot reappear if the proxy never gets to clear it.
    maxAge: 60,
  });
}

/**
 * Read the flash the proxy passed through. The cookie is already gone by the
 * time this runs, so an error is shown once and not again on reload.
 */
export async function readFlash(): Promise<Flash | null> {
  const raw = (await headers()).get(FLASH_HEADER);
  const cookie = raw ? decode(raw) : null;
  if (!cookie) return null;
  return { errors: cookie.errors, values: cookie.token ? takeValues(cookie.token) : undefined };
}
