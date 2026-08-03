"use client";

import { useLang } from "@/context/lang-context";
import { useCart } from "@/context/cart-context";
import { useToast } from "@/context/toast-context";
import { CategoryIcon } from "@/lib/icons";
import { money } from "@/lib/money";
import { BlueprintCorners } from "@/components/blueprint-corners";
import { useRouter } from "next/navigation";
import type { BundleDTO } from "@/lib/types";

export function BundlesView({ bundles }: { bundles: BundleDTO[] }) {
  const router = useRouter();
  const { lang, t } = useLang();
  const cart = useCart();
  const toast = useToast();

  const addBundle = (b: BundleDTO) => {
    for (const it of b.items) {
      cart.add(it.product.id, 1, it.product.finishes.length ? 0 : null);
    }
    toast.show(t.added);
  };

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 14 }}>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push("/"); }} style={{ textDecoration: "none", color: "inherit" }}>{t.home}</a>
        <span>/</span>
        <span style={{ color: "var(--color-text)" }}>{t.bundlesW}</span>
      </div>
      <h1 style={{ margin: "0 0 24px", fontSize: 34, textTransform: "uppercase" }}>{t.bundlesW}</h1>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(320px,1fr))", gap: 22 }}>
        {bundles.map((b) => {
          const orig = b.items.reduce((a, it) => a + it.product.price, 0);
          return (
            <div key={b.id} className="blueprint" style={{ background: "transparent", padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
              <BlueprintCorners />
              <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".12em", textTransform: "uppercase", color: "var(--color-accent)" }}>{t.bundleGift}</span>
              <h2 style={{ margin: 0, fontSize: 24, textTransform: "uppercase" }}>{lang === "en" ? b.nameEn : b.nameUa}</h2>
              <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 70%,transparent)" }}>{lang === "en" ? b.descEn : b.descUa}</p>
              <span style={{ font: "600 10px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 50%,transparent)", marginTop: 2 }}>{t.inSet}</span>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {b.items.map((it) => (
                  <div key={it.product.id} style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <div style={{ width: 38, height: 38, flex: "none", display: "grid", placeItems: "center", border: "1px solid var(--color-divider)", backgroundColor: "var(--color-surface)", color: "var(--color-accent)" }}>
                      <CategoryIcon cat={it.product.categoryId} size={22} />
                    </div>
                    <div>
                      <div style={{ font: "600 14px/1 var(--font-heading)", textTransform: "uppercase" }}>{lang === "en" ? it.product.nameEn : it.product.nameUa}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div style={{ flex: 1 }} />
              <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginTop: 6 }}>
                <span style={{ font: "600 28px/1 var(--font-heading)" }}>{money(b.price, lang)}</span>
                <span style={{ fontSize: 14, textDecoration: "line-through", color: "color-mix(in srgb,var(--color-text) 45%,transparent)" }}>{money(orig, lang)}</span>
              </div>
              <span className="tag tag-accent" style={{ alignSelf: "flex-start" }}>{t.save} {money(orig - b.price, lang)}</span>
              <button type="button" className="btn btn-primary btn-block" onClick={() => addBundle(b)} style={{ height: 44 }}>{t.addBundle}</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
