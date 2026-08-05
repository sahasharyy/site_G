import { cookies } from "next/headers";
import { ADMIN_COOKIE, readSessionToken, type AdminSession } from "./admin-auth";

/** Returns the current admin session (uid + role), or null if unauthenticated. */
export async function getAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  return readSessionToken(store.get(ADMIN_COOKIE)?.value);
}

/** True when the request carries any valid admin session. */
export async function isAdmin(): Promise<boolean> {
  return (await getAdminSession()) !== null;
}

/** True when the request carries a valid OWNER session. */
export async function isOwner(): Promise<boolean> {
  return (await getAdminSession())?.role === "OWNER";
}
