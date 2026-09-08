import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { ADMIN_COOKIE } from "@/lib/admin-auth";
import { revokeSession } from "@/lib/admin-session";

/**
 * Signing out (D1).
 *
 * Deleting the cookie is not signing out — it only stops *this* browser sending
 * the token, while the token itself stays valid for anyone who copied it. The
 * session is revoked in the registry first, so it is dead everywhere; clearing
 * the cookie is then just tidiness.
 */
export async function POST() {
  const store = await cookies();
  const token = store.get(ADMIN_COOKIE)?.value;
  if (token) await revokeSession(prisma, token);
  store.delete(ADMIN_COOKIE);
  return NextResponse.json({ ok: true });
}
