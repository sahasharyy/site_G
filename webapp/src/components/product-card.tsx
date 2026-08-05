"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCart } from "@/context/cart-context";
import { useWishlist } from "@/context/wishlist-context";
import { useCompare } from "@/context/compare-context";
import { useToast } from "@/context/toast-context";
import { useCatalog } from "@/context/catalog-context";
import { ProductThumb } from "./product-thumb";
import { pname, priceLabel, ratingOf, ratingCountOf, stockInfo } from "@/lib/pricing";
import { money } from "@/lib/money";
import { BlueprintCorners } from "./blueprint-corners";
import type { ProductDTO } from "@/lib/types";

export function ProductCard({ product }: { product: ProductDTO }) {
  const router = useRouter();
  const { lang, t } = useLang();
  const cart = useCart();
  const wishlist = useWishlist();
  const compare = useCompare();
  const toast = useToast();
  const { categoryById } = useCatalog();

  const stock = stockInfo(product, lang);
  const wished = wishlist.has(product.id);
  const inCompare = compare.has(product.id);
  const category = categoryById.get(product.categoryId);
  const catLabel = category ? (lang === "en" ? category.nameEn : category.nameUa) : "";

  const goView = () => router.push(`/product/${product.id}`);
  const onAdd = () => {
    if (!stock.in) return;
    cart.add(product.id, 1, product.finishes.length ? 0 : null);
    toast.show(t.added);
  };

  return (
    <div
      className="blueprint"
      style={{ display: "flex", flexDirection: "column", background: "transparent" }}
    >
      <BlueprintCorners />
      <div
        style={{
          position: "relative",
          aspectRatio: "4/3",
          backgroundColor: "var(--color-surface)",
          backgroundImage:
            "repeating-linear-gradient(0deg,transparent 0 23px,rgba(29,31,32,.05) 23px 24px),repeating-linear-gradient(90deg,transparent 0 23px,rgba(29,31,32,.05) 23px 24px)",
          borderBottom: "1px solid var(--color-divider)",
        }}
      >
        <div
          onClick={goView}
          style={{ position: "absolute", inset: 0, cursor: "pointer", display: "grid", placeItems: "center" }}
        >
          <ProductThumb product={product} iconSize={72} />
        </div>
        {product.badge && (
          <span className="tag tag-accent" style={{ position: "absolute", top: 10, left: 10 }}>
            {product.badge === "new" ? (lang === "en" ? "New" : "Новинка") : lang === "en" ? "Promo" : "Акція"}
          </span>
        )}
        <button
          type="button"
          onClick={() => wishlist.toggle(product.id)}
          aria-label="Wishlist"
          style={{
            position: "absolute",
            top: 8,
            right: 8,
            width: 32,
            height: 32,
            padding: 0,
            display: "grid",
            placeItems: "center",
            background: "var(--color-bg)",
            border: "1px solid var(--color-divider)",
            cursor: "pointer",
          }}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill={wished ? "var(--color-accent)" : "none"}
            stroke={wished ? "var(--color-accent)" : "color-mix(in srgb,var(--color-text) 55%,transparent)"}
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21l7.8-7.6 1-1a5.5 5.5 0 0 0 0-7.8z" />
          </svg>
        </button>
        <span
          style={{
            position: "absolute",
            bottom: 8,
            right: 10,
            font: "600 10px/1 var(--font-heading)",
            letterSpacing: ".08em",
            color: "color-mix(in srgb,var(--color-text) 45%,transparent)",
          }}
        >
          {product.sku}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "14px 14px 0", flex: 1 }}>
        <span
          style={{
            font: "600 10px/1 var(--font-heading)",
            letterSpacing: ".1em",
            textTransform: "uppercase",
            color: "var(--color-accent)",
          }}
        >
          {catLabel}
        </span>
        <div
          onClick={goView}
          style={{
            font: "600 19px/1.05 var(--font-heading)",
            cursor: "pointer",
            textTransform: "uppercase",
            letterSpacing: ".01em",
          }}
        >
          {pname(product, lang)}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="var(--color-accent)" stroke="none">
            <path d="M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z" />
          </svg>
          <span style={{ font: "600 13px/1 var(--font-heading)" }}>{ratingOf(product)}</span>
          <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
            ({ratingCountOf(product)})
          </span>
        </div>
        <div style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
          {lang === "en" ? product.lineEn : product.lineUa}
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 8 }}>
          <span
            style={{
              font: "600 24px/1 var(--font-heading)",
              letterSpacing: ".01em",
              color: product.saleRate ? "var(--color-accent)" : "var(--color-text)",
            }}
          >
            {priceLabel(product, lang)}
          </span>
          {!!product.saleRate && (
            <span
              style={{
                fontSize: 14,
                textDecoration: "line-through",
                color: "color-mix(in srgb,var(--color-text) 42%,transparent)",
              }}
            >
              {money(product.price, lang)}
            </span>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: stock.color }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: stock.color, flex: "none" }} />
          {stock.label}
        </div>
        <button
          type="button"
          className="btn btn-primary btn-block"
          style={{ marginTop: 8, gap: 8, opacity: stock.in ? 1 : 0.4, pointerEvents: stock.in ? "auto" : "none" }}
          onClick={onAdd}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="9" cy="20" r="1.4" />
            <circle cx="18" cy="20" r="1.4" />
            <path d="M2 3h2.5l2.2 12.4a1.5 1.5 0 0 0 1.5 1.2h8.6a1.5 1.5 0 0 0 1.5-1.2L21 7H6" />
          </svg>
          {stock.preorder ? t.preorderW : t.addToCart}
        </button>
        <button type="button" className="btn btn-ghost btn-block" style={{ marginTop: 6, justifyContent: "center" }} onClick={goView}>
          {t.details}
        </button>
      </div>
      <button
        type="button"
        onClick={() => compare.toggle(product.id)}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 7,
          marginTop: 12,
          padding: 9,
          border: 0,
          borderTop: "1px solid var(--color-divider)",
          background: inCompare ? "var(--color-accent)" : "transparent",
          color: inCompare ? "var(--color-bg)" : "var(--color-accent)",
          cursor: "pointer",
          font: "600 12px/1 var(--font-heading)",
          letterSpacing: ".04em",
        }}
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M7 4v16M7 4 3 8m4-4 4 4M17 20V4m0 16 4-4m-4 4-4-4" />
        </svg>
        {inCompare ? t.compareRemove : t.compareAdd}
      </button>
    </div>
  );
}
