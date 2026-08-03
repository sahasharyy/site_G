import type { Lang } from "./i18n";
import type { ProductDTO } from "./types";

export type SortMode = "popular" | "priceAsc" | "priceDesc";

export const PRICE_CAP = 120000;

const FACET_DEFS = [
  { key: "material", ua: "Матеріал", en: "Material" },
  { key: "finish", ua: "Колір / оздоблення", en: "Colour / finish" },
  { key: "warranty", ua: "Гарантія", en: "Warranty" },
] as const;

export type FacetKey = (typeof FACET_DEFS)[number]["key"];

interface LocValue {
  ua: string;
  en: string;
}

export function facetValues(p: ProductDTO, key: FacetKey): LocValue[] {
  if (key === "finish") {
    if (p.finishes.length) return p.finishes.map((f) => ({ ua: f.labelUa, en: f.labelEn }));
    return p.specs.filter((s) => s.key === "color").map((s) => ({ ua: s.valueUa, en: s.valueEn }));
  }
  return p.specs.filter((s) => s.key === key).map((s) => ({ ua: s.valueUa, en: s.valueEn }));
}

export function sortProducts(list: ProductDTO[], sort: SortMode): ProductDTO[] {
  const l = list.slice();
  if (sort === "priceAsc") l.sort((a, b) => a.price - b.price);
  else if (sort === "priceDesc") l.sort((a, b) => b.price - a.price);
  else l.sort((a, b) => b.popularity - a.popularity);
  return l;
}

export type FacetSelection = Record<string, string[]>;

export interface FacetOptionVM {
  key: string;
  label: string;
  count: number;
  checked: boolean;
}

export interface FacetGroupVM {
  key: FacetKey;
  label: string;
  options: FacetOptionVM[];
}

export function computeFacetGroups(source: ProductDTO[], selection: FacetSelection, lang: Lang): FacetGroupVM[] {
  return FACET_DEFS.map((def) => {
    const map = new Map<string, { label: string; count: number }>();
    for (const p of source) {
      for (const v of facetValues(p, def.key)) {
        const cur = map.get(v.ua);
        if (cur) cur.count++;
        else map.set(v.ua, { label: lang === "en" ? v.en : v.ua, count: 1 });
      }
    }
    const options: FacetOptionVM[] = Array.from(map.entries()).map(([key, { label, count }]) => ({
      key,
      label,
      count,
      checked: (selection[def.key] || []).includes(key),
    }));
    return { key: def.key, label: lang === "en" ? def.en : def.ua, options };
  }).filter((g) => g.options.length > 0);
}

export function matchesFacets(p: ProductDTO, selection: FacetSelection): boolean {
  return FACET_DEFS.every((def) => {
    const sel = selection[def.key] || [];
    if (!sel.length) return true;
    const vals = facetValues(p, def.key).map((v) => v.ua);
    return sel.some((s) => vals.includes(s));
  });
}
