import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-guard";
import { UsersManager } from "@/components/admin/users-manager";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  const session = await getAdminSession();
  if (!session) redirect("/admin/login");
  if (session.role !== "OWNER") redirect("/admin");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Admins</h1>
      <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 65%,transparent)", maxWidth: "60ch" }}>
        Owners can manage products, orders and other admins. Editors can do everything except manage admin accounts.
      </p>
      <UsersManager currentUserId={session.uid} />
    </div>
  );
}
