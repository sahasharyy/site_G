"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCompare } from "@/context/compare-context";
import { useCatalog } from "@/context/catalog-context";
import { useCart } from "@/context/cart-context";
import { useToast } from "@/context/toast-context";
import { ProductThumb } from "@/components/product-thumb";
import { specLabel } from "@/lib/i18n";
import { priceLabel, pname } from "@/lib/pricing";
import { BlueprintCorners } from "@/components/blueprint-corners";

const CMP_KEYS = ["price", "material", "size", "color", "mount", "warranty"] as const;

export default function ComparePage() {
  const router = useRouter();
  const { lang, t } = useLang();
  const compare = useCompare();
  const cart = useCart();
  const toast = useToast();
  const { productById } = useCatalog();

  const items = compare.ids.map((id) => productById.get(id)).filter((p): p is NonNullable<typeof p> => !!p);

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <h1 style={{ margin: "0 0 22px", fontSize: 34, textTransform: "uppercase" }}>{t.compareW}</h1>
      {items.length === 0 ? (
        <div className="blueprint" style={{ padding: 56, textAlign: "center", background: "transparent" }}>
          <BlueprintCorners />
          <p style={{ margin: 0, fontSize: 16, color: "color-mix(in srgb,var(--color-text) 62%,transparent)" }}>{t.compareEmpty}</p>
        </div>
      ) : (
        <div className="blueprint" style={{ background: "transparent", overflowX: "auto" }}>
          <BlueprintCorners />
          <table className="table" style={{ minWidth: 520, margin: 0 }}>
            <thead>
              <tr>
                <th style={{ width: 120 }}></th>
                {items.map((p) => (
                  <th key={p.id} style={{ verticalAlign: "top", padding: 12 }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 150 }}>
                      <div style={{ position: "relative", overflow: "hidden", width: "100%", aspectRatio: "4/3", display: "grid", placeItems: "center", border: "1px solid var(--color-divider)", backgroundColor: "var(--color-surface)", color: "var(--color-accent)" }}>
                        <ProductThumb product={p} iconSize={40} />
                      </div>
                      <div onClick={() => router.push(`/product/${p.id}`)} style={{ cursor: "pointer", font: "600 16px/1 var(--font-heading)", textTransform: "uppercase", color: "var(--color-text)" }}>
                        {pname(p, lang)}
                      </div>
                      <div style={{ font: "600 16px/1 var(--font-heading)", color: "var(--color-text)" }}>{priceLabel(p, lang)}</div>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="button" className="btn btn-primary" style={{ flex: 1 }} onClick={() => { cart.add(p.id, 1, p.finishes.length ? 0 : null); toast.show(t.added); }}>
                          {t.addToCart}
                        </button>
                        <button type="button" className="btn btn-secondary btn-icon" aria-label="remove" onClick={() => compare.toggle(p.id)}>
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
                        </button>
                      </div>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CMP_KEYS.map((k) => (
                <tr key={k}>
                  <td style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".06em", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                    {k === "price" ? t.price : specLabel(lang, k)}
                  </td>
                  {items.map((p) => {
                    if (k === "price") return <td key={p.id} style={{ fontSize: 14 }}>{priceLabel(p, lang)}</td>;
                    const s = p.specs.find((x) => x.key === k);
                    return <td key={p.id} style={{ fontSize: 14 }}>{s ? (lang === "en" ? s.valueEn : s.valueUa) : "—"}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
