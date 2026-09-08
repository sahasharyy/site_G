/**
 * Reading the current admin session inside a page or route handler.
 *
 * **This is not what keeps `/admin` private.** Authentication happens in
 * `src/proxy.ts`, before any of these routes run, so a route that forgets to
 * call anything here is still unreachable without a session (D1). What these
 * are for is *authorisation* — deciding what an already-authenticated person is
 * allowed to do, which is per-route by nature because it differs per route.
 */

import { cookies, headers } from "next/headers";
import { prisma } from "./db";
import { ADMIN_COOKIE, type AdminSession } from "./admin-auth";
import { readSession } from "./admin-session";
import { ADMIN_SESSION_HEADER } from "./admin-headers";

/**
 * The current session, or null.
 *
 * The proxy has already resolved and validated it, and passes the result on in
 * a header — so the common case costs no second database lookup. The fallback
 * re-reads the cookie for contexts the proxy does not cover.
 */
export async function getAdminSession(): Promise<AdminSession | null> {
  const passed = (await headers()).get(ADMIN_SESSION_HEADER);
  if (passed) {
    try {
      const parsed = JSON.parse(passed) as AdminSession;
      if (typeof parsed.uid === "number" && (parsed.role === "OWNER" || parsed.role === "EDITOR")) {
        return parsed;
      }
    } catch {
      // Fall through to the authoritative check below.
    }
  }
  const store = await cookies();
  return readSession(prisma, store.get(ADMIN_COOKIE)?.value);
}

/** True when the request carries any live admin session. */
export async function isAdmin(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}

/** True when the request carries a live OWNER session. */
export async function isOwner(): Promise<boolean> {
  return (await getAdminSession())?.role === "OWNER";
}
