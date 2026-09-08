/**
 * Carrying form errors across a redirect (C5).
 *
 * The request form posts, and on a validation failure the customer has to get
 * their form back with the mistakes marked and **everything they typed still in
 * it**. With JavaScript that is state in a component; without it, the browser
 * has already navigated away, so the values have to travel somehow.
 *
 * They travel in a short-lived httpOnly cookie rather than in the query string.
 * A query string would put a name, a phone number and a delivery address into
 * the address bar, the browser history, the referer header and every access log
 * between here and the customer — for a form whose whole subject is personal
 * data.
 *
 * Read once, and the clearing happens in `src/proxy.ts`, not here: Next does
 * not allow a cookie to be set or deleted while a Server Component renders —
 * the response headers are already on their way — so a page cannot consume its
 * own flash. The proxy strips the cookie and hands the value to the page in a
 * request header instead, which is the same read-once behaviour done where the
 * response can still be changed.
 */

import { headers } from "next/headers";
import { cookies } from "next/headers";
import type { FieldErrors } from "./request-form";

export const FLASH_COOKIE = "request_flash";

/** How the proxy passes the value through to the page. */
export const FLASH_HEADER = "x-request-flash";

/** A browser drops a cookie over ~4 KB; stay well clear and lose the values first. */
const MAX_BYTES = 3000;

export interface Flash {
  errors: FieldErrors;
  /** What the customer typed, so the form can be handed back filled in. */
  values?: Record<string, string>;
}

/**
 * Base64 so the value is ASCII. It travels as an HTTP header, and these forms
 * are full of Ukrainian text, which a header value cannot carry raw.
 */
function encode(flash: Flash): string {
  return Buffer.from(JSON.stringify(flash), "utf8").toString("base64");
}

function decode(raw: string): Flash | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64").toString("utf8")) as Flash;
    return parsed && typeof parsed === "object" && parsed.errors ? parsed : null;
  } catch {
    return null;
  }
}

/** Called from a Server Action, which is where a cookie may be written. */
export async function setFlash(flash: Flash): Promise<void> {
  const store = await cookies();
  let payload = encode(flash);

  // Errors are what makes the page usable; values are a courtesy. If the two
  // together are too big for a cookie, the courtesy goes.
  if (payload.length > MAX_BYTES) payload = encode({ errors: flash.errors });

  store.set(FLASH_COOKIE, payload, {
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
  return raw ? decode(raw) : null;
}
