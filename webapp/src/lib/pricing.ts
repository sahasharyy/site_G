import type { Lang } from "./i18n";
import { TR } from "./i18n";
import { money } from "./money";
import type { ProductDTO } from "./types";

export function effPrice(p: Pick<ProductDTO, "price" | "saleRate" | "id">): number {
  return p.saleRate ? Math.round((p.price * (1 - p.saleRate)) / 10) * 10 : p.price;
}

export function priceLabel(p: ProductDTO, lang: Lang): string {
  const base = money(effPrice(p), lang);
  return p.unit ? base + " " + TR[lang].perM : base;
}

export function ratingOf(p: Pick<ProductDTO, "popularity">): string {
  return Math.min(5, Math.round((3.8 + (p.popularity / 100) * 1.15) * 10) / 10).toFixed(1);
}

export function ratingCountOf(p: Pick<ProductDTO, "popularity">): number {
  return Math.round(p.popularity / 3) + 4;
}

export interface StockInfo {
  in: boolean;
  preorder: boolean;
  label: string;
  color: string;
}

export function stockInfo(p: Pick<ProductDTO, "stockStatus" | "lowQty">, lang: Lang): StockInfo {
  const t = TR[lang];
  if (p.stockStatus === "OUT_OF_STOCK") {
    return { in: false, preorder: false, label: t.outOfStockW, color: "color-mix(in srgb,var(--color-text) 45%,transparent)" };
  }
  if (p.stockStatus === "PREORDER") {
    return { in: true, preorder: true, label: t.preorderShips, color: "#c07a2b" };
  }
  if (p.stockStatus === "LOW_STOCK" && p.lowQty != null) {
    return { in: true, preorder: false, label: t.onlyLeft(p.lowQty), color: "#c07a2b" };
  }
  return { in: true, preorder: false, label: t.inStock, color: "var(--color-accent)" };
}

export function pname(p: Pick<ProductDTO, "nameUa" | "nameEn">, lang: Lang): string {
  return lang === "en" ? p.nameEn : p.nameUa;
}

export function ploc(p: { ua?: string; en?: string } | string | null | undefined, lang: Lang): string {
  if (!p) return "";
  if (typeof p === "string") return p;
  return (lang === "en" ? p.en : p.ua) ?? "";
}

export function catLabel(cat: { nameUa: string; nameEn: string } | undefined, lang: Lang): string {
  if (!cat) return "";
  return lang === "en" ? cat.nameEn : cat.nameUa;
}

/** Delivery is free once the discounted subtotal reaches this threshold (UAH). */
export const FREE_DELIVERY_THRESHOLD = 5000;
export const STANDARD_DELIVERY_COST = 150;

export function deliveryCost(subtotalAfterDiscount: number, subtotal: number): number {
  if (subtotal === 0) return 0;
  return subtotalAfterDiscount >= FREE_DELIVERY_THRESHOLD ? 0 : STANDARD_DELIVERY_COST;
}
