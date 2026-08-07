"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCart, keyOfLine } from "@/context/cart-context";
import { useWishlist } from "@/context/wishlist-context";
import { useRecent } from "@/context/recent-context";
import { useCatalog } from "@/context/catalog-context";
import { ProductThumb } from "./product-thumb";
import { MobileMenu } from "./mobile-menu";
import { effPrice } from "@/lib/pricing";
import { money } from "@/lib/money";

export function Header() {
  const router = useRouter();
  const { lang, setLang, t } = useLang();
  const cart = useCart();
  const wishlist = useWishlist();
  const recent = useRecent();
  const { categories, productById } = useCatalog();
  const [query, setQuery] = useState("");
  const [miniOpen, setMiniOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const runSearch = (q: string) => {
    const query = q.trim();
    if (!query) return;
    recent.add(query);
    router.push(`/search?q=${encodeURIComponent(query)}`);
  };

  const navCats = categories.slice(0, 5);

  const lines = cart.lines
    .map((l) => {
      const p = productById.get(l.id);
      if (!p) return null;
      const key = keyOfLine(l);
      const finish = l.finish != null ? p.finishes[l.finish] : null;
      return { l, p, key, finish };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return (
    <header
      style={{
        position: "sticky",
        top: 0,
        zIndex: 40,
        background: "var(--color-bg)",
        borderBottom: "1px solid var(--color-divider)",
      }}
    >
      <div style={{ maxWidth: 1240, margin: "0 auto", display: "flex", alignItems: "center", gap: 20, padding: "14px 24px" }}>
        <button
          type="button"
          className="gb-burger btn btn-secondary btn-icon"
          onClick={() => setMenuOpen(true)}
          aria-label="Menu"
          style={{ flex: "none", marginRight: -6 }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
        </button>
        <div
          onClick={() => router.push("/")}
          style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 9, marginRight: 6 }}
        >
          <span style={{ font: "600 24px/1 var(--font-heading)", letterSpacing: ".16em" }}>GEBERIT</span>
          <span style={{ width: 1, height: 20, background: "var(--color-divider)" }} />
          <span
            style={{
              font: "600 10px/1.1 var(--font-heading)",
              letterSpacing: ".1em",
              color: "var(--color-accent)",
              textTransform: "uppercase",
            }}
          >
            {t.shop}
          </span>
        </div>

        <nav className="gb-navlinks">
          {navCats.map((c) => (
            <a
              key={c.id}
              href="#"
              onClick={(e) => {
                e.preventDefault();
                router.push(`/category/${c.id}`);
              }}
              style={{ fontSize: 14, color: "var(--color-text)", textDecoration: "none" }}
            >
              {lang === "en" ? c.nameEn : c.nameUa}
            </a>
          ))}
          <a
            href="#"
            onClick={(e) => {
              e.preventDefault();
              router.push("/bundles");
            }}
            style={{ fontSize: 14, color: "var(--color-accent)", textDecoration: "none", fontWeight: 600 }}
          >
            {t.bundlesW}
          </a>
        </nav>

        <div style={{ flex: 1 }} />

        <form
          className="gb-headsearch"
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query);
          }}
          style={{ gap: 0, width: 250, flex: "none" }}
        >
          <input
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search}
            aria-label="Search"
            style={{ borderRight: 0, flex: 1, minWidth: 0 }}
          />
          <button type="submit" className="btn btn-secondary btn-icon" aria-label="Search">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
          </button>
        </form>

        <div className="seg" role="group" aria-label="Language" style={{ flexShrink: 0, whiteSpace: "nowrap" }}>
          <label className="seg-opt" style={{ flexShrink: 0 }}>
            <input type="radio" name="gb-lang" checked={lang === "ua"} onChange={() => setLang("ua")} />
            UA
          </label>
          <label className="seg-opt" style={{ flexShrink: 0 }}>
            <input type="radio" name="gb-lang" checked={lang === "en"} onChange={() => setLang("en")} />
            EN
          </label>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-icon"
          onClick={() => router.push("/wishlist")}
          aria-label={t.wishW}
          style={{ position: "relative", flex: "none" }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />
          </svg>
          {wishlist.ids.length > 0 && (
            <span
              style={{
                position: "absolute",
                top: -6,
                right: -6,
                minWidth: 18,
                height: 18,
                padding: "0 4px",
                display: "inline-grid",
                placeItems: "center",
                background: "var(--color-accent)",
                color: "var(--color-bg)",
                font: "600 11px/1 var(--font-heading)",
              }}
            >
              {wishlist.ids.length}
            </span>
          )}
        </button>

        <div style={{ position: "relative", flex: "none" }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setMiniOpen((o) => !o)}
            style={{ position: "relative", gap: 8 }}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="9" cy="20" r="1.4" />
              <circle cx="18" cy="20" r="1.4" />
              <path d="M2 3h2.5l2.2 12.4a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6" />
            </svg>
            <span style={{ fontFamily: "var(--font-heading)" }}>{t.cart}</span>
            {cart.count > 0 && (
              <span
                key={cart.count}
                style={{
                  minWidth: 20,
                  height: 20,
                  padding: "0 5px",
                  display: "inline-grid",
                  placeItems: "center",
                  background: "var(--color-accent)",
                  color: "var(--color-bg)",
                  font: "600 12px/1 var(--font-heading)",
                  animation: "gb-pop .3s ease",
                }}
              >
                {cart.count}
              </span>
            )}
          </button>

          {miniOpen && (
            <>
              <div onClick={() => setMiniOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 50 }} />
              <div
                className="blueprint"
                style={{
                  position: "absolute",
                  top: "calc(100% + 10px)",
                  right: 0,
                  width: 340,
                  maxWidth: "88vw",
                  zIndex: 55,
                  background: "var(--color-bg)",
                  boxShadow: "var(--shadow-lg)",
                  padding: 16,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                {lines.length === 0 ? (
                  <p style={{ margin: "8px 0", textAlign: "center", fontSize: 14, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
                    {t.miniEmpty}
                  </p>
                ) : (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 280, overflowY: "auto" }}>
                      {lines.map(({ l, p, key, finish }) => (
                        <div key={key} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                          <div
                            style={{
                              position: "relative",
                              overflow: "hidden",
                              width: 44,
                              height: 44,
                              flex: "none",
                              display: "grid",
                              placeItems: "center",
                              border: "1px solid var(--color-divider)",
                              backgroundColor: "var(--color-surface)",
                              color: "var(--color-accent)",
                            }}
                          >
                            <ProductThumb product={p} iconSize={26} />
                          </div>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ font: "600 14px/1.05 var(--font-heading)", textTransform: "uppercase" }}>
                              {lang === "en" ? p.nameEn : p.nameUa}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5 }}>
                              <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--color-divider)" }}>
                                <button type="button" className="btn" onClick={() => cart.setQty(key, l.qty - 1)} style={{ border: 0, width: 26, height: 26, padding: 0 }} aria-label="minus">
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M5 12h14" /></svg>
                                </button>
                                <span style={{ minWidth: 24, textAlign: "center", font: "600 13px/1 var(--font-heading)" }}>{l.qty}</span>
                                <button type="button" className="btn" onClick={() => cart.setQty(key, l.qty + 1)} style={{ border: 0, width: 26, height: 26, padding: 0 }} aria-label="plus">
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                                </button>
                              </div>
                              {finish && (
                                <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                                  × {money(effPrice(p), lang)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                            <button type="button" onClick={() => cart.remove(key)} aria-label={t.removeW} style={{ border: 0, background: "none", padding: 0, cursor: "pointer", color: "color-mix(in srgb,var(--color-text) 45%,transparent)" }}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                            </button>
                            <span style={{ font: "600 14px/1 var(--font-heading)" }}>{money(effPrice(p) * l.qty, lang)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: "1px solid var(--color-divider)", paddingTop: 10 }}>
                      <span style={{ font: "600 13px/1 var(--font-heading)", textTransform: "uppercase" }}>{t.total}</span>
                      <span style={{ font: "600 20px/1 var(--font-heading)" }}>
                        {money(lines.reduce((a, { p, l }) => a + effPrice(p) * l.qty, 0), lang)}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className="btn btn-secondary" style={{ flex: 1 }} onClick={() => { setMiniOpen(false); router.push("/cart"); }}>
                        {t.viewCart}
                      </button>
                      <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => { setMiniOpen(false); router.push("/checkout"); }}>
                        {t.checkout}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  );
}
