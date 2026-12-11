import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { ADMIN_COOKIE } from "@/lib/admin-auth";
import { revokeSession } from "@/lib/admin-session";

/**
 * Sign out — a form, not a fetch.
 *
 * The previous version was a client component posting with `fetch` and then
 * calling `router.push`. As a plain form it needs no JavaScript and cannot
 * leave someone looking at an admin page they are no longer signed in to
 * because a request failed quietly.
 */
export function LogoutButton() {
  async function logout() {
    "use server";
    const store = await cookies();
    const token = store.get(ADMIN_COOKIE)?.value;
    // Revoke, don't merely forget: the token is dead everywhere, not just here.
    if (token) await revokeSession(prisma, token);
    store.delete(ADMIN_COOKIE);
    redirect("/admin/login");
  }

  return (
    <form action={logout} style={{ marginTop: 8 }}>
      <button type="submit" className="btn btn-secondary" style={{ width: "100%", justifyContent: "center" }}>
        Вийти
      </button>
    </form>
  );
}
