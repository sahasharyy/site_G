"use client";

import { useRouter, usePathname } from "next/navigation";
import type { AdminRole } from "@/lib/admin-auth";

const LINKS: { href: string; label: string; ownerOnly?: boolean }[] = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/products", label: "Products" },
  { href: "/admin/categories", label: "Categories" },
  { href: "/admin/bundles", label: "Bundles" },
  { href: "/admin/orders", label: "Orders" },
  { href: "/admin/reviews", label: "Reviews" },
  { href: "/admin/promos", label: "Promo codes" },
  { href: "/admin/stores", label: "Stores" },
  { href: "/admin/users", label: "Admins", ownerOnly: true },
];

export function AdminNav({ role }: { role: AdminRole }) {
  const router = useRouter();
  const pathname = usePathname();
  const links = LINKS.filter((l) => !l.ownerOnly || role === "OWNER");

  const logout = async () => {
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  };

  return (
    <aside
      style={{
        width: 220,
        flex: "none",
        borderRight: "1px solid var(--color-divider)",
        padding: "24px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 4,
        minHeight: "100vh",
        position: "sticky",
        top: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, paddingInline: 8 }}>
        <span style={{ font: "600 20px/1 var(--font-heading)", letterSpacing: ".14em" }}>GEBERIT</span>
        <span style={{ font: "600 10px/1 var(--font-heading)", letterSpacing: ".1em", color: "var(--color-accent)", textTransform: "uppercase" }}>Admin</span>
      </div>
      <span style={{ paddingInline: 8, marginBottom: 16, fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
        {role === "OWNER" ? "Owner" : "Editor"}
      </span>
      {links.map((l) => {
        const active = l.href === "/admin" ? pathname === "/admin" : pathname?.startsWith(l.href);
        return (
          <a
            key={l.href}
            href="#"
            onClick={(e) => {
              e.preventDefault();
              router.push(l.href);
            }}
            style={{
              padding: "9px 10px",
              fontSize: 14,
              textDecoration: "none",
              color: active ? "var(--color-bg)" : "var(--color-text)",
              background: active ? "var(--color-accent)" : "transparent",
              fontFamily: "var(--font-heading)",
              fontWeight: 600,
              letterSpacing: ".02em",
            }}
          >
            {l.label}
          </a>
        );
      })}
      <div style={{ flex: 1 }} />
      <a
        href="#"
        onClick={(e) => {
          e.preventDefault();
          router.push("/");
        }}
        style={{ padding: "9px 10px", fontSize: 13, textDecoration: "none", color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}
      >
        ← View store
      </a>
      <button type="button" className="btn btn-secondary" onClick={logout} style={{ justifyContent: "center", marginTop: 8 }}>
        Log out
      </button>
    </aside>
  );
}
