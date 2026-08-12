"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCatalog } from "@/context/catalog-context";
import { useRecent } from "@/context/recent-context";
import { useWishlist } from "@/context/wishlist-context";
import { useCompare } from "@/context/compare-context";
import { CategoryIcon } from "@/lib/icons";

export function MobileMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const { categories } = useCatalog();
  const recent = useRecent();
  const wishlist = useWishlist();
  const compare = useCompare();
  const [query, setQuery] = useState("");

  if (!open) return null;

  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    recent.add(q);
    onClose();
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  const secondary: { label: string; href: string; badge?: number }[] = [
    { label: t.bundlesW, href: "/bundles" },
    { label: t.wishW, href: "/wishlist", badge: wishlist.ids.length || undefined },
    { label: t.compareW, href: "/compare", badge: compare.ids.length || undefined },
    { label: t.storesW, href: "/stores" },
    { label: t.ordersW, href: "/orders" },
    { label: t.warrantyW, href: "/warranty" },
  ];

  const linkStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "13px 4px",
    borderBottom: "1px solid color-mix(in srgb,var(--color-text) 8%,transparent)",
    textDecoration: "none",
    color: "var(--color-text)",
    fontFamily: "var(--font-heading)",
    fontWeight: 600,
    fontSize: 16,
    textTransform: "uppercase",
    letterSpacing: ".01em",
    cursor: "pointer",
    background: "none",
    border: 0,
    borderBottomWidth: 1,
    borderBottomStyle: "solid",
    borderBottomColor: "color-mix(in srgb,var(--color-text) 8%,transparent)",
    width: "100%",
    textAlign: "left",
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 60 }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: "color-mix(in srgb,var(--color-neutral-900) 45%,transparent)" }} />
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          bottom: 0,
          width: "min(340px, 88vw)",
          background: "var(--color-bg)",
          borderRight: "1px solid var(--color-divider)",
          boxShadow: "var(--shadow-lg)",
          padding: "16px 20px 28px",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          overflowY: "auto",
          animation: "gb-drawer-in .2s ease",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ font: "600 20px/1 var(--font-heading)", letterSpacing: ".14em" }}>GEBERIT</span>
            <span style={{ font: "600 9px/1.1 var(--font-heading)", letterSpacing: ".1em", color: "var(--color-accent)", textTransform: "uppercase" }}>{t.shop}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close menu" className="btn btn-secondary btn-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        <form onSubmit={runSearch} style={{ display: "flex", gap: 0, marginBottom: 6 }}>
          <input className="input" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t.search} aria-label="Search" style={{ borderRight: 0, flex: 1, minWidth: 0 }} />
          <button type="submit" className="btn btn-secondary btn-icon" aria-label="Search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
          </button>
        </form>

        <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginTop: 4 }}>
          {t.categoriesWord}
        </span>
        {categories.map((c) => (
          <button key={c.id} type="button" onClick={() => go(`/category/${c.id}`)} style={linkStyle}>
            <span style={{ width: 24, height: 24, display: "grid", placeItems: "center", color: "var(--color-accent)", flex: "none" }}>
              <CategoryIcon cat={c.icon} size={22} />
            </span>
            {lang === "en" ? c.nameEn : c.nameUa}
          </button>
        ))}

        <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginTop: 14 }}>
          {t.shop}
        </span>
        {secondary.map((s) => (
          <button key={s.href} type="button" onClick={() => go(s.href)} style={linkStyle}>
            <span style={{ flex: 1 }}>{s.label}</span>
            {s.badge != null && (
              <span style={{ minWidth: 20, height: 20, padding: "0 5px", display: "inline-grid", placeItems: "center", background: "var(--color-accent)", color: "var(--color-bg)", font: "600 11px/1 var(--font-heading)" }}>{s.badge}</span>
            )}
          </button>
        ))}

        <div style={{ marginTop: 18, display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{lang === "en" ? "Language" : "Мова"}</span>
          <div className="seg" role="group" aria-label="Language">
            <label className="seg-opt"><input type="radio" name="gb-lang-m" checked={lang === "ua"} onChange={() => setLang("ua")} />UA</label>
            <label className="seg-opt"><input type="radio" name="gb-lang-m" checked={lang === "en"} onChange={() => setLang("en")} />EN</label>
          </div>
        </div>
      </div>
    </div>
  );
}
