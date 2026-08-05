"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCatalog } from "@/context/catalog-context";
import { useCart } from "@/context/cart-context";
import { useWishlist } from "@/context/wishlist-context";
import { useCompare } from "@/context/compare-context";
import { useToast } from "@/context/toast-context";
import { ProductThumb } from "./product-thumb";
import { specLabel } from "@/lib/i18n";
import { money } from "@/lib/money";
import { pname, priceLabel, ratingCountOf, ratingOf, stockInfo } from "@/lib/pricing";
import { sortProducts } from "@/lib/listing";
import { BlueprintCorners } from "@/components/blueprint-corners";
import { ProductCard } from "@/components/product-card";
import { notFound } from "next/navigation";

export function ProductDetailView({ id }: { id: string }) {
  const router = useRouter();
  const { lang, t } = useLang();
  const { products, categoryById } = useCatalog();
  const cart = useCart();
  const wishlist = useWishlist();
  const compare = useCompare();
  const toast = useToast();

  const product = products.find((p) => p.id === id);
  const [qty, setQty] = useState(1);
  const [finishIdx, setFinishIdx] = useState(0);

  if (!product) {
    notFound();
  }
  const p = product!;

  const category = categoryById.get(p.categoryId);
  const catLabel = category ? (lang === "en" ? category.nameEn : category.nameUa) : "";
  const stock = stockInfo(p, lang);
  const fi = Math.min(finishIdx, Math.max(0, p.finishes.length - 1));
  const wished = wishlist.has(p.id);
  const inCompare = compare.has(p.id);

  const relSameCat = sortProducts(
    products.filter((x) => x.categoryId === p.categoryId && x.id !== p.id),
    "popular"
  );
  const related = (
    relSameCat.length < 4
      ? relSameCat.concat(sortProducts(products.filter((x) => x.categoryId !== p.categoryId), "popular").slice(0, 4 - relSameCat.length))
      : relSameCat
  ).slice(0, 4);

  const onAdd = () => {
    if (!stock.in) return;
    cart.add(p.id, qty, p.finishes.length ? fi : null);
    toast.show(t.added);
  };

  const specs = p.specs.map((s) => ({
    label: specLabel(lang, s.key),
    value: s.key === "color" && p.finishes.length ? (lang === "en" ? p.finishes[fi].labelEn : p.finishes[fi].labelUa) : lang === "en" ? s.valueEn : s.valueUa,
  }));

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 18, flexWrap: "wrap" }}>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push("/"); }} style={{ textDecoration: "none", color: "inherit" }}>{t.home}</a>
        <span>/</span>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push(`/category/${p.categoryId}`); }} style={{ textDecoration: "none", color: "inherit" }}>{catLabel}</a>
        <span>/</span>
        <span style={{ color: "var(--color-text)" }}>{pname(p, lang)}</span>
      </div>

      <div className="gb-two" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 36, alignItems: "start" }}>
        <div
          className="blueprint"
          style={{
            position: "relative", aspectRatio: "1/1", display: "grid", placeItems: "center",
            backgroundColor: "var(--color-surface)",
            backgroundImage: "repeating-linear-gradient(0deg,transparent 0 31px,rgba(29,31,32,.05) 31px 32px),repeating-linear-gradient(90deg,transparent 0 31px,rgba(29,31,32,.05) 31px 32px)",
          }}
        >
          <BlueprintCorners />
          {p.badge && (
            <span className="tag tag-accent" style={{ position: "absolute", top: 14, left: 14 }}>
              {p.badge === "new" ? (lang === "en" ? "New" : "Новинка") : lang === "en" ? "Promo" : "Акція"}
            </span>
          )}
          <span style={{ position: "absolute", bottom: 14, right: 16, font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", color: "color-mix(in srgb,var(--color-text) 45%,transparent)" }}>
            {p.sku}
          </span>
          <div style={{ color: "var(--color-accent)" }}>
            <ProductThumb product={p} iconSize={150} strokeWidth={1} fit="contain" />
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".14em", textTransform: "uppercase", color: "var(--color-accent)" }}>{catLabel}</span>
          <h1 style={{ margin: 0, fontSize: 38, textTransform: "uppercase", lineHeight: 1 }}>{pname(p, lang)}</h1>
          <span style={{ fontSize: 15, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{lang === "en" ? p.lineEn : p.lineUa}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--color-accent)" stroke="none"><path d="M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z" /></svg>
            <span style={{ font: "600 15px/1 var(--font-heading)" }}>{ratingOf(p)}</span>
            <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.basedOnW(ratingCountOf(p))}</span>
          </div>
          <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "color-mix(in srgb,var(--color-text) 78%,transparent)" }}>{lang === "en" ? p.descEn : p.descUa}</p>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 4 }}>
            <span style={{ font: "600 40px/1 var(--font-heading)", color: p.saleRate ? "var(--color-accent)" : "var(--color-text)" }}>{priceLabel(p, lang)}</span>
            {!!p.saleRate && (
              <span style={{ fontSize: 18, textDecoration: "line-through", color: "color-mix(in srgb,var(--color-text) 42%,transparent)" }}>{money(p.price, lang)}</span>
            )}
            <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.taxNote}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, color: stock.color }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: stock.color }} />
            {stock.label}
          </div>
          {p.finishes.length > 1 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 9, marginTop: 2 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
                <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.finishW}</span>
                <span style={{ fontSize: 14, color: "var(--color-text)" }}>{lang === "en" ? p.finishes[fi].labelEn : p.finishes[fi].labelUa}</span>
              </div>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {p.finishes.map((f, idx) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFinishIdx(idx)}
                    title={lang === "en" ? f.labelEn : f.labelUa}
                    aria-label={lang === "en" ? f.labelEn : f.labelUa}
                    style={{
                      width: 40, height: 40, padding: 0, cursor: "pointer", background: f.swatch,
                      border: "1px solid var(--color-divider)",
                      boxShadow: idx === fi ? "0 0 0 2px var(--color-bg),0 0 0 3px var(--color-accent)" : "none",
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          <div style={{ display: "flex", gap: 12, alignItems: "stretch", marginTop: 6 }}>
            <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--color-divider)" }}>
              <button type="button" className="btn" onClick={() => setQty((q) => Math.max(1, q - 1))} style={{ border: 0, width: 44, height: 46 }} aria-label="minus">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M5 12h14" /></svg>
              </button>
              <span style={{ minWidth: 40, textAlign: "center", font: "600 18px/1 var(--font-heading)" }}>{qty}</span>
              <button type="button" className="btn" onClick={() => setQty((q) => q + 1)} style={{ border: 0, width: 44, height: 46 }} aria-label="plus">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
              </button>
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onAdd}
              style={{ flex: 1, height: 46, fontSize: 15, letterSpacing: ".02em", gap: 8, opacity: stock.in ? 1 : 0.4, pointerEvents: stock.in ? "auto" : "none" }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2 3h2.5l2.2 12.4a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6" />
              </svg>
              {stock.preorder ? t.preorderW : t.addToCart}
            </button>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 2 }}>
            <button type="button" className="btn btn-secondary" style={{ flex: 1, gap: 7 }} onClick={() => wishlist.toggle(p.id)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill={wished ? "var(--color-accent)" : "none"} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" /></svg>
              {wished ? t.saved : t.saveW}
            </button>
            <button type="button" className="btn btn-secondary" style={{ flex: 1, gap: 7 }} onClick={() => compare.toggle(p.id)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 4v16M7 4 3 8m4-4 4 4M17 20V4m0 16 4-4m-4 4-4-4" /></svg>
              {inCompare ? t.compareRemove : t.compareAdd}
            </button>
          </div>
          <div style={{ display: "flex", gap: 20, flexWrap: "wrap", marginTop: 8, fontSize: 13, color: "color-mix(in srgb,var(--color-text) 62%,transparent)" }}>
            <span>✓ {t.delivery}</span><span>✓ {stock.label}</span>
          </div>
        </div>
      </div>

      <section style={{ margin: "48px 0 0" }}>
        <h2 style={{ margin: "0 0 16px", fontSize: 24, textTransform: "uppercase" }}>{t.specs}</h2>
        <div className="blueprint" style={{ background: "transparent" }}>
          <BlueprintCorners />
          <table className="table" style={{ margin: 0 }}>
            <tbody>
              {specs.map((s, i) => (
                <tr key={i}>
                  <td style={{ width: "38%", color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{s.label}</td>
                  <td style={{ fontWeight: 500 }}>{s.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section style={{ margin: "48px 0 0" }}>
        <h2 style={{ margin: "0 0 18px", fontSize: 24, textTransform: "uppercase" }}>{t.reviewsW}</h2>
        {p.reviews.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 16 }}>
            {p.reviews.map((rv) => (
              <div key={rv.id} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 8 }}>
                <BlueprintCorners />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ font: "600 15px/1 var(--font-heading)" }}>{rv.author}</span>
                  <span style={{ fontSize: 14, letterSpacing: 1 }}>
                    <span style={{ color: "var(--color-accent)" }}>{"★★★★★".slice(0, rv.rating)}</span>
                    <span style={{ color: "color-mix(in srgb,var(--color-text) 22%,transparent)" }}>{"★★★★★".slice(rv.rating)}</span>
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "color-mix(in srgb,var(--color-text) 75%,transparent)" }}>
                  {lang === "en" ? rv.textEn : rv.textUa}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="blueprint" style={{ background: "transparent", padding: 28, textAlign: "center" }}>
            <BlueprintCorners />
            <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{t.noReviewsW}</p>
          </div>
        )}
      </section>

      <section style={{ margin: "48px 0 12px" }}>
        <h2 style={{ margin: "0 0 18px", fontSize: 24, textTransform: "uppercase" }}>{t.related}</h2>
        <div className="gb-prodgrid" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 20 }}>
          {related.map((rp) => (
            <ProductCard key={rp.id} product={rp} />
          ))}
        </div>
      </section>
    </div>
  );
}
