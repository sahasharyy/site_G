"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";

export function Footer() {
  const router = useRouter();
  const { t } = useLang();

  const link = (href: string, label: string) => (
    <a
      href="#"
      onClick={(e) => {
        e.preventDefault();
        router.push(href);
      }}
      style={{ fontSize: 13, textDecoration: "none", color: "var(--color-text)" }}
    >
      {label}
    </a>
  );

  return (
    <footer style={{ borderTop: "1px solid var(--color-divider)", marginTop: 40, background: "var(--color-bg)" }}>
      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "34px 24px", display: "flex", justifyContent: "space-between", gap: 40, flexWrap: "wrap" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: "34ch" }}>
          <span style={{ font: "600 22px/1 var(--font-heading)", letterSpacing: ".14em" }}>GEBERIT</span>
          <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.footerTagline}</span>
        </div>
        <div style={{ display: "flex", gap: 44, flexWrap: "wrap" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
              {t.shop}
            </span>
            {link("/bundles", t.bundlesW)}
            {link("/wishlist", t.wishW)}
            {link("/compare", t.compareW)}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
              Geberit
            </span>
            {link("/stores", t.storesW)}
            {link("/orders", t.ordersW)}
            {link("/warranty", t.warrantyW)}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
              Admin
            </span>
            {link("/admin", "Admin panel")}
          </div>
        </div>
      </div>
      <div style={{ maxWidth: 1240, margin: "0 auto", padding: "0 24px 26px", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
        {t.footerNote}
      </div>
    </footer>
  );
}
