import Link from "next/link";
import { headers } from "next/headers";
import type { AdminRole } from "@/lib/admin-auth";
import { LogoutButton } from "./logout-button";

/**
 * The admin sidebar.
 *
 * A server component now. The previous one was a client component whose links
 * were `<a href="#">` with an onClick calling `router.push` — which is not a
 * link: it cannot be opened in a new tab, middle-clicked, or followed at all if
 * the script fails. Real `<Link>`s cost nothing and behave like the web.
 *
 * Promo codes, bundles, reviews, stores and warranty registration are not here
 * and are not coming back; they are outside the MVP.
 */

const LINKS: { href: string; label: string; ownerOnly?: boolean }[] = [
  { href: "/admin", label: "Огляд" },
  { href: "/admin/catalog", label: "Каталог" },
  { href: "/admin/requests", label: "Заявки" },
  { href: "/admin/imports", label: "Імпорт" },
  { href: "/admin/prices", label: "Ціни" },
  { href: "/admin/settings", label: "Налаштування", ownerOnly: true },
  { href: "/admin/users", label: "Адміністратори", ownerOnly: true },
];

export async function AdminNav({ role }: { role: AdminRole }) {
  // The proxy puts the path in a header, so the active link can be worked out
  // on the server rather than after hydration.
  const pathname = (await headers()).get("x-pathname") ?? "";
  const links = LINKS.filter((l) => !l.ownerOnly || role === "OWNER");

  return (
    <aside
      className="admin-nav"
      aria-label="Адміністрування"
      style={{
        width: 210,
        flex: "none",
        borderRight: "1px solid var(--color-divider)",
        padding: "24px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 3,
        minHeight: "100vh",
        position: "sticky",
        top: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, paddingInline: 8 }}>
        <span style={{ font: "600 20px/1 var(--font-heading)", letterSpacing: ".14em" }}>GEBERIT</span>
        <span
          style={{
            font: "600 10px/1 var(--font-heading)",
            letterSpacing: ".1em",
            color: "var(--color-accent)",
            textTransform: "uppercase",
          }}
        >
          Admin
        </span>
      </div>
      <span
        style={{
          paddingInline: 8,
          marginBottom: 16,
          fontSize: 11,
          letterSpacing: ".08em",
          textTransform: "uppercase",
          color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
        }}
      >
        {role === "OWNER" ? "Власник" : "Редактор"}
      </span>

      {links.map((l) => {
        const active = l.href === "/admin" ? pathname === "/admin" : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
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
          </Link>
        );
      })}

      <div style={{ flex: 1 }} />
      <Link
        href="/uk"
        style={{
          padding: "9px 10px",
          fontSize: 13,
          textDecoration: "none",
          color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
        }}
      >
        ← До вітрини
      </Link>
      <LogoutButton />
    </aside>
  );
}
