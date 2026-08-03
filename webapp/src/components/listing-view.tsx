"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCatalog } from "@/context/catalog-context";
import { useRecent } from "@/context/recent-context";
import { ProductCard } from "@/components/product-card";
import { BlueprintCorners } from "@/components/blueprint-corners";
import { money } from "@/lib/money";
import { computeFacetGroups, matchesFacets, sortProducts, PRICE_CAP, type SortMode, type FacetSelection } from "@/lib/listing";
import { pname } from "@/lib/pricing";
import type { ProductDTO } from "@/lib/types";

const POPULAR_QUERIES = ["Sigma", "Duofix", "AquaClean", "iCon", "CleanLine"];

interface ListingViewProps {
  mode: "category" | "search";
  catId?: string; // undefined or 'all' means all products
  query?: string;
}

export function ListingView({ mode, catId, query }: ListingViewProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { lang, t } = useLang();
  const { products, categories } = useCatalog();
  const recent = useRecent();

  const sort = (searchParams.get("sort") as SortMode) || "popular";
  const priceMax = Number(searchParams.get("priceMax") || PRICE_CAP);
  const facets: FacetSelection = {};
  for (const key of ["material", "finish", "warranty"]) {
    const v = searchParams.get(key);
    if (v) facets[key] = v.split(",").filter(Boolean);
  }
  const activeCat = mode === "category" ? catId || "all" : null;

  function updateParams(patch: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function toggleFacet(key: string, value: string) {
    const cur = facets[key] || [];
    const next = cur.includes(value) ? cur.filter((x) => x !== value) : [...cur, value];
    updateParams({ [key]: next.length ? next.join(",") : null });
  }

  function clearFilters() {
    router.replace(pathname, { scroll: false });
  }

  const source: ProductDTO[] =
    mode === "search"
      ? products.filter((p) => {
          const q = (query || "").trim().toLowerCase();
          if (!q) return true;
          const cat = categories.find((c) => c.id === p.categoryId);
          const catLbl = cat ? (lang === "en" ? cat.nameEn : cat.nameUa) : "";
          return (
            pname(p, lang).toLowerCase().includes(q) ||
            (lang === "en" ? p.lineEn : p.lineUa).toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q) ||
            catLbl.toLowerCase().includes(q)
          );
        })
      : activeCat === "all"
        ? products
        : products.filter((p) => p.categoryId === activeCat);

  const facetMatched = source.filter((p) => matchesFacets(p, facets));
  const filtered = facetMatched.filter((p) => p.price <= priceMax);
  const listed = sortProducts(filtered, sort);
  const facetGroups = computeFacetGroups(source, facets, lang);
  const activeFacetCount = Object.values(facets).reduce((a, v) => a + v.length, 0);
  const hasActiveFilters = activeFacetCount > 0 || priceMax < PRICE_CAP;

  const activeCategory = mode === "category" && activeCat !== "all" ? categories.find((c) => c.id === activeCat) : null;
  const listingTitle =
    mode === "search"
      ? (lang === "en" ? "Search: " : "Пошук: ") + '"' + (query || "") + '"'
      : activeCategory
        ? lang === "en"
          ? activeCategory.nameEn
          : activeCategory.nameUa
        : t.allProducts;

  const recentChips = recent.recent;

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 14 }}>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push("/"); }} style={{ textDecoration: "none", color: "inherit" }}>
          {t.home}
        </a>
        <span>/</span>
        <span style={{ color: "var(--color-text)" }}>{listingTitle}</span>
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 22, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 34, textTransform: "uppercase" }}>{listingTitle}</h1>
          <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.results(listed.length)}</span>
        </div>
        <label className="field" style={{ display: "flex", alignItems: "center", gap: 10, margin: 0 }}>
          <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 60%,transparent)", whiteSpace: "nowrap" }}>{t.sort}</span>
          <select className="input" value={sort} onChange={(e) => updateParams({ sort: e.target.value === "popular" ? null : e.target.value })} style={{ width: "auto", minWidth: 180 }}>
            <option value="popular">{t.sortPopular}</option>
            <option value="priceAsc">{t.sortPriceAsc}</option>
            <option value="priceDesc">{t.sortPriceDesc}</option>
          </select>
        </label>
      </div>
      <div className="gb-catlayout" style={{ display: "grid", gridTemplateColumns: "230px 1fr", gap: 28, alignItems: "start" }}>
        <aside className="blueprint" style={{ padding: 20, background: "transparent", position: "sticky", top: 88 }}>
          <BlueprintCorners />
          <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
            {t.categoriesWord}
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 2, margin: "12px 0 22px" }}>
            <a
              href="#"
              onClick={(e) => { e.preventDefault(); router.push("/category/all"); }}
              style={{
                display: "flex", justifyContent: "space-between", padding: "7px 0", textDecoration: "none", fontSize: 14,
                color: mode === "category" && activeCat === "all" ? "var(--color-accent)" : "var(--color-text)",
                borderBottom: "1px solid color-mix(in srgb,var(--color-text) 6%,transparent)",
              }}
            >
              <span>{t.allProducts}</span><span style={{ opacity: 0.55 }}>{products.length}</span>
            </a>
            {categories.map((c) => {
              const n = products.filter((p) => p.categoryId === c.id).length;
              return (
                <a
                  key={c.id}
                  href="#"
                  onClick={(e) => { e.preventDefault(); router.push(`/category/${c.id}`); }}
                  style={{
                    display: "flex", justifyContent: "space-between", padding: "7px 0", textDecoration: "none", fontSize: 14,
                    color: mode === "category" && activeCat === c.id ? "var(--color-accent)" : "var(--color-text)",
                    borderBottom: "1px solid color-mix(in srgb,var(--color-text) 6%,transparent)",
                  }}
                >
                  <span>{lang === "en" ? c.nameEn : c.nameUa}</span><span style={{ opacity: 0.55 }}>{n}</span>
                </a>
              );
            })}
          </div>
          <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
            {t.price}
          </span>
          <div style={{ marginTop: 14 }}>
            <input
              type="range"
              min={0}
              max={PRICE_CAP}
              step={500}
              value={priceMax}
              onChange={(e) => updateParams({ priceMax: Number(e.target.value) >= PRICE_CAP ? null : e.target.value })}
              style={{ width: "100%", accentColor: "var(--color-accent)" }}
            />
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 60%,transparent)", marginTop: 6 }}>
              <span>{money(0, lang)}</span>
              <span style={{ color: "var(--color-accent)", fontWeight: 600 }}>≤ {money(priceMax, lang)}</span>
            </div>
          </div>
          {facetGroups.map((g) => (
            <div key={g.key} style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 8 }}>
                {g.label}
              </span>
              {g.options.map((o) => (
                <label key={o.key} className="radio" style={{ display: "flex", alignItems: "center", gap: 9, padding: "5px 0", cursor: "pointer", fontSize: 13 }}>
                  <input type="checkbox" checked={o.checked} onChange={() => toggleFacet(g.key, o.key)} style={{ accentColor: "var(--color-accent)", width: 15, height: 15, flex: "none" }} />
                  <span style={{ flex: 1 }}>{o.label}</span>
                  <span style={{ opacity: 0.5, fontSize: 12 }}>{o.count}</span>
                </label>
              ))}
            </div>
          ))}
          {hasActiveFilters && (
            <button type="button" className="btn btn-ghost btn-block" onClick={clearFilters} style={{ marginTop: 20, justifyContent: "center", gap: 7 }}>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
              {t.resetFilters}
            </button>
          )}
        </aside>
        <div>
          {mode === "search" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14, marginBottom: 24 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                  {t.popularQ}
                </span>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {POPULAR_QUERIES.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => { recent.add(q); router.push(`/search?q=${encodeURIComponent(q)}`); }}
                      style={{ padding: "6px 13px", border: "1px solid var(--color-divider)", background: "transparent", color: "var(--color-text)", cursor: "pointer", fontSize: 13 }}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
              {recentChips.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                    {t.recentQ}
                  </span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {recentChips.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => { recent.add(q); router.push(`/search?q=${encodeURIComponent(q)}`); }}
                        style={{ padding: "6px 13px", border: "1px solid var(--color-divider)", background: "transparent", color: "color-mix(in srgb,var(--color-text) 75%,transparent)", cursor: "pointer", fontSize: 13 }}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {listed.length > 0 ? (
            <div className="gb-prodgrid" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
              {listed.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          ) : (
            <div className="blueprint" style={{ padding: 48, textAlign: "center", background: "transparent" }}>
              <BlueprintCorners />
              <p style={{ margin: 0, fontSize: 16, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{t.empty}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
