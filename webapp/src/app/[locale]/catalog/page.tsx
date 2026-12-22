import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { searchClient, parseCatalogState, toSearchQuery, searchProducts, catalogHref, pageOutOfRange, withPage } from "@/lib/search";
import type { RawSearchParams } from "@/lib/search";
import { SearchBox } from "@/components/search-box";
import { CatalogResults, CategoryNav } from "@/components/catalog-view";
import { categoryTree } from "@/lib/catalog-tree";
import { dictionary, isLocale, localeAlternates, localePath, type Locale } from "@/lib/locale";
import { siteUrl } from "@/lib/site";
import { indexingFor, robotsMeta } from "@/lib/seo/indexing";
import { MarketingEvent } from "@/components/marketing";
import { listingEvent } from "@/lib/marketing/events";

export const dynamic = "force-dynamic";

/**
 * The catalogue. A server component, and it has to stay one.
 *
 * Everything the page shows is decided from the query string before any HTML is
 * produced: the facets are counted by the search index, the results are fetched
 * server-side, and what reaches the browser is a finished page. No filter state
 * exists in the client, so there is none to lose when the sort order changes.
 */

const PER_PAGE = 24;

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const [{ locale }, rawParams] = await Promise.all([props.params, props.searchParams]);
  if (!isLocale(locale)) return {};
  const t = dictionary(locale);

  // A `?q=` on the catalogue *is* the search results page on this site, and the
  // policy table puts search out of the index.
  const basePath = localePath(locale, "catalog");
  const verdict = indexingFor(basePath, parseCatalogState(rawParams));

  return {
    title: t.catalogue,
    description: t.metaCatalogue,
    robots: robotsMeta(verdict),
    alternates: {
      canonical: `${siteUrl()}${verdict.canonicalPath}`,
      languages: localeAlternates("catalog", siteUrl()),
    },
  };
}

export default async function CatalogPage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ locale }, rawParams] = await Promise.all([props.params, props.searchParams]);
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);
  const state = parseCatalogState(rawParams);

  const [outcome, rate, tree] = await Promise.all([
    searchProducts(searchClient(), toSearchQuery(state, PER_PAGE)),
    getEurRate(prisma),
    categoryTree(l),
  ]);

  const lastPage = pageOutOfRange(state.page, outcome.total, PER_PAGE);
  if (lastPage !== null) redirect(catalogHref(withPage(state, lastPage), localePath(l, "catalog")));

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 24px" }}>
      <MarketingEvent event={listingEvent(localePath(l, "catalog"), outcome.hits, Number(rate), l, state.q)} />
      <h1 style={{ font: "600 30px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 6 }}>
        {state.cat ?? (state.q ? `${t.search}: ${state.q}` : t.catalogue)}
      </h1>
      <p
        style={{
          fontSize: 12,
          color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
          marginBottom: 28,
        }}
      >
        {t.indicativePrice}
      </p>
      <div style={{ marginBottom: 24 }}>
        <SearchBox locale={l} defaultValue={state.q ?? ""} />
      </div>
      {/* On a phone the results come first and the navigation after them —
          it used to take two screens of scrolling to reach a product (QA M11).
          CSS order only: the HTML, and so a screen reader, keeps the menu
          first, and nothing needs JavaScript. */}
      <a href="#facets" className="listing-jump">
        {t.categoriesAndFilters} ↓
      </a>
      <div className="listing" style={{ display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div id="filters" className="listing-side" style={{ width: 240, flex: "none" }}>
          <CategoryNav tree={tree} locale={l} />
        </div>
        <div style={{ flex: 1, minWidth: 320 }}>
          <CatalogResults state={state} outcome={outcome} rate={Number(rate)} locale={l} />
        </div>
      </div>
    </main>
  );
}
