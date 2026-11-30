import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-guard";
import { AdminNav } from "@/components/admin/admin-nav";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const session = await getAdminSession();
  if (!session) {
    redirect("/admin/login");
  }

  return (
    <div className="admin-shell" style={{ display: "flex", minHeight: "100vh", background: "var(--color-bg)" }}>
      <AdminNav role={session.role} />
      <main className="admin-main" style={{ flex: 1, minWidth: 0, padding: "28px 32px", maxWidth: 1100 }}>{children}</main>
    </div>
  );
}
