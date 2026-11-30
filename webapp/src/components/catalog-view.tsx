/**
 * Catalogue listing — server components only.
 *
 * Every control here is a link. Not a stylistic choice: a filter that is a
 * button needs state, state needs a client component, and a client component
 * with 4 000 positions in it is the thing this project exists to stop. Links
 * carry the whole state in their href, so the server can answer any of them
 * cold, a crawler can follow them, and the back button works for free.
 */

import Link from "next/link";
import {
  activeFacetCount,
  catalogHref,
  clearFacets,
  isFacetActive,
  toggleFacet,
  withPage,
  withSort,
  CATALOG_PATH,
  type CatalogState,
  type FacetName,
} from "@/lib/search";
import type { ProductDocument, SearchOutcome, SortOrder } from "@/lib/search";
import { dictionary, localePath, INTL_LOCALE, type Locale } from "@/lib/locale";

const sortLabels = (t: ReturnType<typeof dictionary>): Record<SortOrder, string> => ({
  relevance: t.sortRelevance,
  price_asc: t.sortPriceAsc,
  price_desc: t.sortPriceDesc,
  name: t.sortName,
});

const facetLabels = (t: ReturnType<typeof dictionary>): Record<FacetName, string> => ({
  color: t.colour,
  material: t.material,
  mounting: t.mounting,
  actuation: t.actuation,
});

/** The product name in this locale, falling back to Ukrainian (contract §8). */
function docName(doc: ProductDocument, locale: Locale): string {
  const value = locale === "en" ? doc.name_en : locale === "ru" ? doc.name_ru : doc.name_uk;
  return value && value.trim() !== "" ? value : doc.name_uk;
}

/** Facet name → the field Meilisearch counts it under. */
const FACET_FIELDS: Record<FacetName, string> = {
  color: "color",
  material: "material",
  mounting: "mounting_type",
  actuation: "actuation_type",
};

const money = (n: number, locale: Locale) =>
  new Intl.NumberFormat(INTL_LOCALE[locale], { maximumFractionDigits: 0 }).format(Math.round(n));

const label = {
  font: "600 11px/1 var(--font-heading)",
  letterSpacing: ".1em",
  textTransform: "uppercase" as const,
  color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
};

function Corners() {
  return (
    <>
      <i className="corner" />
      <i className="corner" />
      <i className="corner" />
      <i className="corner" />
    </>
  );
}

export function SortControl({
  state,
  basePath,
  locale,
}: {
  state: CatalogState;
  basePath: string;
  locale: Locale;
}) {
  const t = dictionary(locale);
  const SORT_LABELS = sortLabels(t);
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <span style={label}>{t.sort}</span>
      {(Object.keys(SORT_LABELS) as SortOrder[]).map((s) => {
        const active = state.sort === s;
        return (
          <Link
            key={s}
            // withSort keeps the filters and the page. That single call is the
            // whole fix for what broke the old site.
            href={catalogHref(withSort(state, s), basePath)}
            rel="nofollow"
            style={{
              fontSize: 13,
              padding: "5px 10px",
              textDecoration: "none",
              border: "1px solid var(--color-divider)",
              background: active ? "var(--color-accent)" : "transparent",
              color: active ? "var(--color-bg)" : "var(--color-text)",
            }}
          >
            {SORT_LABELS[s]}
          </Link>
        );
      })}
    </div>
  );
}

export function FacetSidebar({
  state,
  facets,
  basePath,
  locale,
}: {
  state: CatalogState;
  facets: Record<string, Record<string, number>>;
  basePath: string;
  locale: Locale;
}) {
  const t = dictionary(locale);
  const FACET_LABELS = facetLabels(t);
  const active = activeFacetCount(state);

  return (
    <aside style={{ width: 240, flex: "none", display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <span style={label}>{t.filters}</span>
        {active > 0 && (
          <Link href={catalogHref(clearFacets(state), basePath)} style={{ fontSize: 12, color: "var(--color-accent)" }}>
            {t.reset} ({active})
          </Link>
        )}
      </div>

      {(Object.keys(FACET_LABELS) as FacetName[]).map((facet) => {
        const counts = facets[FACET_FIELDS[facet]] ?? {};
        const values = Object.keys(counts).sort((a, b) => counts[b] - counts[a] || a.localeCompare(b, "uk"));
        if (values.length === 0) return null;

        return (
          <div key={facet} style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <span style={label}>{FACET_LABELS[facet]}</span>
            {values.map((value) => {
              const on = isFacetActive(state, facet, value);
              return (
                <Link
                  key={value}
                  href={catalogHref(toggleFacet(state, facet, value), basePath)}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 10,
                    fontSize: 13,
                    textDecoration: "none",
                    color: on ? "var(--color-accent)" : "var(--color-text)",
                    fontWeight: on ? 600 : 400,
                  }}
                >
                  <span>
                    {on ? "× " : ""}
                    {value.replace(/_/g, " ")}
                  </span>
                  <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
                    {counts[value]}
                  </span>
                </Link>
              );
            })}
          </div>
        );
      })}
    </aside>
  );
}

export function ProductTile({ doc, rate, locale }: { doc: ProductDocument; rate: number; locale: Locale }) {
  const t = dictionary(locale);
  const uah = doc.priceEur * (doc.rateOverride ?? rate);
  return (
    <article className="blueprint" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
      <Corners />
      <span style={{ ...label, color: "var(--color-accent)" }}>{doc.article}</span>
      <Link
        href={localePath(locale, `product/${doc.slug}`)}
        style={{ font: "600 16px/1.25 var(--font-heading)", textDecoration: "none", color: "var(--color-text)" }}
      >
        {docName(doc, locale)}
      </Link>
      <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
        {doc.collection ?? doc.category_uk ?? ""}
      </span>
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ font: "600 20px/1 var(--font-heading)" }}>{money(uah, locale)} ₴</span>
        {doc.hasPriceOverride && (
          <span
            style={{
              fontSize: 12,
              textDecoration: "line-through",
              color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
            }}
          >
            {money(doc.priceEurBase * rate, locale)} ₴
          </span>
        )}
      </div>
      <span style={{ fontSize: 12, color: doc.inStock ? "var(--color-accent)" : "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
        {doc.inStock ? t.inStock : t.onOrder}
      </span>
    </article>
  );
}

export function Pagination({
  state,
  total,
  perPage,
  basePath,
  locale,
}: {
  state: CatalogState;
  total: number;
  perPage: number;
  basePath: string;
  locale: Locale;
}) {
  const t = dictionary(locale);
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (pages <= 1) return null;
  const window = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === pages || Math.abs(n - state.page) <= 2
  );

  return (
    <nav style={{ display: "flex", gap: 6, marginTop: 28 }} aria-label={t.pages}>
      {window.map((n, i) => (
        <span key={n} style={{ display: "contents" }}>
          {i > 0 && window[i - 1] !== n - 1 && <span style={{ padding: "5px 4px" }}>…</span>}
          <Link
            href={catalogHref(withPage(state, n), basePath)}
            aria-current={n === state.page ? "page" : undefined}
            style={{
              fontSize: 13,
              padding: "5px 11px",
              textDecoration: "none",
              border: "1px solid var(--color-divider)",
              background: n === state.page ? "var(--color-accent)" : "transparent",
              color: n === state.page ? "var(--color-bg)" : "var(--color-text)",
            }}
          >
            {n}
          </Link>
        </span>
      ))}
    </nav>
  );
}

export function CatalogResults({
  state,
  outcome,
  rate,
  locale,
  basePath,
}: {
  state: CatalogState;
  outcome: SearchOutcome;
  rate: number;
  locale: Locale;
  /** Where the links point. A category page keeps its category in the path. */
  basePath?: string;
}) {
  const t = dictionary(locale);
  const base = basePath ?? localePath(locale, CATALOG_PATH.replace(/^\//, ""));
  return (
    <div className="results" style={{ display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>
      <div id="facets" className="results-facets">
        <FacetSidebar state={state} facets={outcome.facets} basePath={base} locale={locale} />
      </div>
      <div className="results-main" style={{ flex: 1, minWidth: 320 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
          <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
            {t.found}: {outcome.total}
          </span>
          <SortControl state={state} basePath={base} locale={locale} />
        </div>

        {outcome.fallback !== "none" && (
          <p
            className="blueprint"
            style={{ padding: "12px 14px", marginBottom: 16, fontSize: 13 }}
          >
            <Corners />
            {outcome.fallback === "filters_dropped"
              ? t.widened
              : t.otherFinishes}
          </p>
        )}

        {outcome.hits.length === 0 ? (
          <p style={{ fontSize: 14 }}>{t.nothingFound}</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 12 }}>
            {outcome.hits.map((doc) => (
              <ProductTile key={doc.id} doc={doc} rate={rate} locale={locale} />
            ))}
          </div>
        )}

        <Pagination state={state} total={outcome.total} perPage={outcome.perPage} basePath={base} locale={locale} />
      </div>
    </div>
  );
}

/**
 * Category navigation.
 *
 * Plain links to plain URLs. A crawler walks this to reach every category, and
 * a customer with JavaScript disabled uses it exactly as anyone else does.
 */
export function CategoryNav({
  tree,
  activeSlug,
  locale,
}: {
  tree: import("@/lib/catalog-tree").CategoryNode[];
  activeSlug?: string;
  locale: Locale;
}) {
  const t = dictionary(locale);
  if (tree.length === 0) return null;
  return (
    <nav style={{ display: "flex", flexDirection: "column", gap: 14 }} aria-label={t.categories}>
      <span style={label}>Категорії</span>
      {tree.map((node) => (
        <div key={node.id} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <Link
            href={localePath(locale, `category/${node.slug}`)}
            style={{
              fontSize: 14,
              textDecoration: "none",
              fontWeight: node.slug === activeSlug ? 600 : 500,
              color: node.slug === activeSlug ? "var(--color-accent)" : "var(--color-text)",
            }}
          >
            {node.nameUk}{" "}
            <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{node.count}</span>
          </Link>
          {node.children.map((child) => (
            <Link
              key={child.id}
              href={localePath(locale, `category/${child.slug}`)}
              style={{
                fontSize: 13,
                paddingLeft: 12,
                textDecoration: "none",
                color: child.slug === activeSlug ? "var(--color-accent)" : "color-mix(in srgb,var(--color-text) 75%,transparent)",
                fontWeight: child.slug === activeSlug ? 600 : 400,
              }}
            >
              {child.nameUk}{" "}
              <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{child.count}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Ancestors of the current category, as links. */
export function Breadcrumb({
  trail,
  current,
  locale,
}: {
  trail: { slug: string; nameUk: string }[];
  current: string;
  locale: Locale;
}) {
  const t = dictionary(locale);
  return (
    <nav aria-label={t.categories} style={{ fontSize: 12, marginBottom: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
      <Link
        href={localePath(locale, "catalog")}
        style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)", textDecoration: "none" }}
      >
        {t.catalogue}
      </Link>
      {trail.map((c) => (
        <span key={c.slug} style={{ display: "contents" }}>
          <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>/</span>
          <Link
            href={localePath(locale, `category/${c.slug}`)}
            style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)", textDecoration: "none" }}
          >
            {c.nameUk}
          </Link>
        </span>
      ))}
      <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>/</span>
      <span>{current}</span>
    </nav>
  );
}
