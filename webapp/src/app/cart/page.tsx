"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCart } from "@/context/cart-context";
import { usePromo } from "@/context/promo-context";
import { useCatalog } from "@/context/catalog-context";
import { useCartLines } from "@/hooks/use-cart-lines";
import { money } from "@/lib/money";
import { deliveryCost } from "@/lib/pricing";
import { BlueprintCorners } from "@/components/blueprint-corners";
import { ProductThumb } from "@/components/product-thumb";

export default function CartPage() {
  const router = useRouter();
  const { lang, t } = useLang();
  const cart = useCart();
  const promo = usePromo();
  const { categoryById } = useCatalog();
  const { lines, subtotal } = useCartLines();

  const discount = promo.code ? Math.round(subtotal * promo.rate) : 0;
  const delivery = deliveryCost(subtotal - discount, subtotal);
  const total = subtotal - discount + delivery;

  if (lines.length === 0) {
    return (
      <div style={{ padding: "24px 0 12px" }}>
        <h1 style={{ margin: "0 0 22px", fontSize: 34, textTransform: "uppercase" }}>{t.cart}</h1>
        <div className="blueprint" style={{ padding: 56, textAlign: "center", background: "transparent" }}>
          <BlueprintCorners />
          <p style={{ margin: "0 0 20px", fontSize: 17, color: "color-mix(in srgb,var(--color-text) 62%,transparent)" }}>{t.emptyCart}</p>
          <button type="button" className="btn btn-primary" onClick={() => router.push("/")} style={{ height: 44, paddingInline: 22 }}>
            {t.continue}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <h1 style={{ margin: "0 0 22px", fontSize: 34, textTransform: "uppercase" }}>{t.cart}</h1>
      <div className="gb-two" style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 28, alignItems: "start" }}>
        <div className="blueprint" style={{ background: "transparent" }}>
          <BlueprintCorners />
          {lines.map(({ line, key, product, lineTotal }) => {
            const category = categoryById.get(product.categoryId);
            const finish = line.finish != null ? product.finishes[line.finish] : null;
            return (
              <div key={key} style={{ display: "flex", gap: 16, alignItems: "center", padding: 16, borderBottom: "1px solid color-mix(in srgb,var(--color-text) 8%,transparent)" }}>
                <div style={{ position: "relative", overflow: "hidden", width: 76, height: 76, flex: "none", display: "grid", placeItems: "center", border: "1px solid var(--color-divider)", backgroundColor: "var(--color-surface)", color: "var(--color-accent)" }}>
                  <ProductThumb product={product} iconSize={30} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div onClick={() => router.push(`/product/${product.id}`)} style={{ cursor: "pointer", font: "600 17px/1 var(--font-heading)", textTransform: "uppercase" }}>
                    {lang === "en" ? product.nameEn : product.nameUa}
                  </div>
                  <div style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginTop: 4 }}>
                    {(category ? (lang === "en" ? category.nameEn : category.nameUa) : "") + " · " + product.sku}
                  </div>
                  {finish && (
                    <div style={{ fontSize: 12, color: "var(--color-accent)", marginTop: 3 }}>
                      {lang === "en" ? finish.labelEn : finish.labelUa}
                    </div>
                  )}
                  <div style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)", marginTop: 4 }}>
                    {money(product.price, lang)}
                    {product.unit ? " " + t.perM : ""}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--color-divider)" }}>
                  <button type="button" className="btn" onClick={() => cart.setQty(key, line.qty - 1)} style={{ border: 0, width: 34, height: 36 }} aria-label="minus">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 12h14" /></svg>
                  </button>
                  <span style={{ minWidth: 34, textAlign: "center", font: "600 15px/1 var(--font-heading)" }}>{line.qty}</span>
                  <button type="button" className="btn" onClick={() => cart.setQty(key, line.qty + 1)} style={{ border: 0, width: 34, height: 36 }} aria-label="plus">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
                  </button>
                </div>
                <div style={{ width: 110, textAlign: "right", font: "600 18px/1 var(--font-heading)" }}>{money(lineTotal, lang)}</div>
                <button type="button" className="btn" onClick={() => cart.remove(key)} aria-label="remove" style={{ border: 0, width: 36, height: 36, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" /></svg>
                </button>
              </div>
            );
          })}
        </div>
        <div className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 14, position: "sticky", top: 88 }}>
          <BlueprintCorners />
          <span style={{ font: "600 12px/1 var(--font-heading)", letterSpacing: ".12em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.summary}</span>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
            <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{t.subtotal}</span>
            <span>{money(subtotal, lang)}</span>
          </div>
          {discount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--color-accent)" }}>
              <span>{t.discountW} · {promo.code}</span>
              <span>−{money(discount, lang)}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
            <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{t.deliveryW}</span>
            <span>{delivery === 0 ? t.free : money(delivery, lang)}</span>
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
            <input
              className="input"
              value={promo.input}
              onChange={(e) => promo.setInput(e.target.value)}
              placeholder={t.promoPh}
              aria-label={t.promoW}
              style={{ flex: 1, minWidth: 0, height: 38 }}
            />
            <button type="button" className="btn btn-secondary" onClick={() => promo.apply()} style={{ height: 38 }}>
              {t.applyW}
            </button>
          </div>
          {promo.code && <span style={{ fontSize: 12, color: "var(--color-accent)" }}>✓ {t.promoOk}</span>}
          {promo.error && <span style={{ fontSize: 12, color: "#c0392b" }}>{t.promoErr}</span>}
          <div style={{ height: 1, background: "var(--color-divider)", margin: "2px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ font: "600 16px/1 var(--font-heading)", textTransform: "uppercase" }}>{t.total}</span>
            <span style={{ font: "600 26px/1 var(--font-heading)" }}>{money(total, lang)}</span>
          </div>
          <button type="button" className="btn btn-primary btn-block" onClick={() => router.push("/checkout")} style={{ height: 46, marginTop: 6 }}>
            {t.checkout}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => router.push("/")} style={{ justifyContent: "center" }}>
            {t.continue}
          </button>
        </div>
      </div>
    </div>
  );
}
