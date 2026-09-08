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

const SORT_LABELS: Record<SortOrder, string> = {
  relevance: "За релевантністю",
  price_asc: "Дешевші спершу",
  price_desc: "Дорожчі спершу",
  name: "За назвою",
};

const FACET_LABELS: Record<FacetName, string> = {
  color: "Колір",
  material: "Матеріал",
  mounting: "Монтаж",
  actuation: "Привід",
};

/** Facet name → the field Meilisearch counts it under. */
const FACET_FIELDS: Record<FacetName, string> = {
  color: "color",
  material: "material",
  mounting: "mounting_type",
  actuation: "actuation_type",
};

const money = (n: number) =>
  new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 }).format(Math.round(n));

const label = {
  font: "600 11px/1 var(--font-heading)",
  letterSpacing: ".1em",
  textTransform: "uppercase" as const,
  color: "color-mix(in srgb,var(--color-text) 50%,transparent)",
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

export function SortControl({ state, basePath }: { state: CatalogState; basePath: string }) {
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <span style={label}>Сортування</span>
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
}: {
  state: CatalogState;
  facets: Record<string, Record<string, number>>;
  basePath: string;
}) {
  const active = activeFacetCount(state);

  return (
    <aside style={{ width: 240, flex: "none", display: "flex", flexDirection: "column", gap: 22 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <span style={label}>Фільтри</span>
        {active > 0 && (
          <Link href={catalogHref(clearFacets(state), basePath)} style={{ fontSize: 12, color: "var(--color-accent)" }}>
            Скинути ({active})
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
                  <span style={{ color: "color-mix(in srgb,var(--color-text) 45%,transparent)" }}>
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

export function ProductTile({ doc, rate }: { doc: ProductDocument; rate: number }) {
  const uah = doc.priceEur * (doc.rateOverride ?? rate);
  return (
    <article className="blueprint" style={{ padding: "16px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
      <Corners />
      <span style={{ ...label, color: "var(--color-accent)" }}>{doc.article}</span>
      <Link
        href={`/product/${doc.slug}`}
        style={{ font: "600 16px/1.25 var(--font-heading)", textDecoration: "none", color: "var(--color-text)" }}
      >
        {doc.name_uk}
      </Link>
      <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
        {doc.collection ?? doc.category_uk ?? ""}
      </span>
      <div style={{ flex: 1 }} />
      <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
        <span style={{ font: "600 20px/1 var(--font-heading)" }}>{money(uah)} ₴</span>
        {doc.hasPriceOverride && (
          <span
            style={{
              fontSize: 12,
              textDecoration: "line-through",
              color: "color-mix(in srgb,var(--color-text) 45%,transparent)",
            }}
          >
            {money(doc.priceEurBase * rate)} ₴
          </span>
        )}
      </div>
      <span style={{ fontSize: 12, color: doc.inStock ? "var(--color-accent)" : "color-mix(in srgb,var(--color-text) 45%,transparent)" }}>
        {doc.inStock ? "В наявності" : "Під замовлення"}
      </span>
    </article>
  );
}

export function Pagination({
  state,
  total,
  perPage,
  basePath,
}: {
  state: CatalogState;
  total: number;
  perPage: number;
  basePath: string;
}) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  if (pages <= 1) return null;
  const window = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => n === 1 || n === pages || Math.abs(n - state.page) <= 2
  );

  return (
    <nav style={{ display: "flex", gap: 6, marginTop: 28 }} aria-label="Сторінки">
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
  basePath = CATALOG_PATH,
}: {
  state: CatalogState;
  outcome: SearchOutcome;
  rate: number;
  /** Where the links point. A category page keeps its category in the path. */
  basePath?: string;
}) {
  return (
    <div style={{ display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>
      <FacetSidebar state={state} facets={outcome.facets} basePath={basePath} />
      <div style={{ flex: 1, minWidth: 320 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 18 }}>
          <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
            Знайдено: {outcome.total}
          </span>
          <SortControl state={state} basePath={basePath} />
        </div>

        {outcome.fallback !== "none" && (
          <p
            className="blueprint"
            style={{ padding: "12px 14px", marginBottom: 16, fontSize: 13 }}
          >
            <Corners />
            {outcome.fallback === "filters_dropped"
              ? "За вашими фільтрами нічого не знайшлося — показано ширшу вибірку."
              : "Такого артикула немає — показано інші виконання цього виробу."}
          </p>
        )}

        {outcome.hits.length === 0 ? (
          <p style={{ fontSize: 14 }}>Нічого не знайдено. Спробуйте інший артикул або скиньте фільтри.</p>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 12 }}>
            {outcome.hits.map((doc) => (
              <ProductTile key={doc.id} doc={doc} rate={rate} />
            ))}
          </div>
        )}

        <Pagination state={state} total={outcome.total} perPage={outcome.perPage} basePath={basePath} />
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
}: {
  tree: import("@/lib/catalog-tree").CategoryNode[];
  activeSlug?: string;
}) {
  if (tree.length === 0) return null;
  return (
    <nav style={{ display: "flex", flexDirection: "column", gap: 14 }} aria-label="Категорії">
      <span style={label}>Категорії</span>
      {tree.map((node) => (
        <div key={node.id} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
          <Link
            href={`/category/${node.slug}`}
            style={{
              fontSize: 14,
              textDecoration: "none",
              fontWeight: node.slug === activeSlug ? 600 : 500,
              color: node.slug === activeSlug ? "var(--color-accent)" : "var(--color-text)",
            }}
          >
            {node.nameUk}{" "}
            <span style={{ color: "color-mix(in srgb,var(--color-text) 40%,transparent)" }}>{node.count}</span>
          </Link>
          {node.children.map((child) => (
            <Link
              key={child.id}
              href={`/category/${child.slug}`}
              style={{
                fontSize: 13,
                paddingLeft: 12,
                textDecoration: "none",
                color: child.slug === activeSlug ? "var(--color-accent)" : "color-mix(in srgb,var(--color-text) 75%,transparent)",
                fontWeight: child.slug === activeSlug ? 600 : 400,
              }}
            >
              {child.nameUk}{" "}
              <span style={{ color: "color-mix(in srgb,var(--color-text) 40%,transparent)" }}>{child.count}</span>
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Ancestors of the current category, as links. */
export function Breadcrumb({ trail, current }: { trail: { slug: string; nameUk: string }[]; current: string }) {
  return (
    <nav aria-label="Навігація" style={{ fontSize: 12, marginBottom: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
      <Link href="/catalog" style={{ color: "color-mix(in srgb,var(--color-text) 60%,transparent)", textDecoration: "none" }}>
        Каталог
      </Link>
      {trail.map((t) => (
        <span key={t.slug} style={{ display: "contents" }}>
          <span style={{ color: "color-mix(in srgb,var(--color-text) 35%,transparent)" }}>/</span>
          <Link
            href={`/category/${t.slug}`}
            style={{ color: "color-mix(in srgb,var(--color-text) 60%,transparent)", textDecoration: "none" }}
          >
            {t.nameUk}
          </Link>
        </span>
      ))}
      <span style={{ color: "color-mix(in srgb,var(--color-text) 35%,transparent)" }}>/</span>
      <span>{current}</span>
    </nav>
  );
}
