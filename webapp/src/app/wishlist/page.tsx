"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useWishlist } from "@/context/wishlist-context";
import { useCatalog } from "@/context/catalog-context";
import { ProductCard } from "@/components/product-card";
import { BlueprintCorners } from "@/components/blueprint-corners";

export default function WishlistPage() {
  const router = useRouter();
  const { t } = useLang();
  const wishlist = useWishlist();
  const { productById } = useCatalog();

  const products = wishlist.ids.map((id) => productById.get(id)).filter((p): p is NonNullable<typeof p> => !!p);

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 14 }}>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push("/"); }} style={{ textDecoration: "none", color: "inherit" }}>{t.home}</a>
        <span>/</span>
        <span style={{ color: "var(--color-text)" }}>{t.wishW}</span>
      </div>
      <h1 style={{ margin: "0 0 22px", fontSize: 34, textTransform: "uppercase" }}>{t.wishW}</h1>
      {products.length === 0 ? (
        <div className="blueprint" style={{ padding: 56, textAlign: "center", background: "transparent" }}>
          <BlueprintCorners />
          <p style={{ margin: "0 0 20px", fontSize: 17, color: "color-mix(in srgb,var(--color-text) 62%,transparent)" }}>{t.wishEmpty}</p>
          <button type="button" className="btn btn-primary" onClick={() => router.push("/")} style={{ height: 44, paddingInline: 22 }}>{t.continue}</button>
        </div>
      ) : (
        <div className="gb-prodgrid" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(240px,1fr))", gap: 20 }}>
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
