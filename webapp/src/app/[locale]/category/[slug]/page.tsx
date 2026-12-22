import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { searchClient, parseCatalogState, toSearchQuery, searchProducts, catalogHref, pageOutOfRange, withPage } from "@/lib/search";
import type { RawSearchParams } from "@/lib/search";
import { categoryBySlug, categoryTree, findCategoryNode } from "@/lib/catalog-tree";
import { SearchBox } from "@/components/search-box";
import { CatalogResults, CategoryNav, Breadcrumb } from "@/components/catalog-view";
import { dictionary, fillTemplate, isLocale, localeAlternates, localePath, type Locale } from "@/lib/locale";
import { siteUrl } from "@/lib/site";
import { indexingFor, robotsMeta } from "@/lib/seo/indexing";
import { MarketingEvent } from "@/components/marketing";
import { listingEvent } from "@/lib/marketing/events";

export const dynamic = "force-dynamic";

/**
 * A category listing. Server-rendered, like the catalogue it shares its
 * components with.
 *
 * The category lives in the path and the rest of the state in the query string,
 * so a category has exactly one address and its facets, sort and page are all
 * linkable from it. `curl` on this URL returns the products and the facet
 * counts; nothing here needs a browser to become readable.
 */

const PER_PAGE = 24;

export async function generateMetadata(props: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const [{ locale, slug }, rawParams] = await Promise.all([props.params, props.searchParams]);
  if (!isLocale(locale)) return {};
  const category = await categoryBySlug(slug, locale);
  if (!category) return { title: "404" };

  // The indexing policy is decided by the URL's state, so the meta tags are
  // computed from the same parsed state the page renders from — a filtered or
  // sorted view cannot end up claiming to be the bare category.
  const basePath = localePath(locale, `category/${slug}`);
  const verdict = indexingFor(basePath, parseCatalogState(rawParams));

  return {
    title: category.nameUk,
    description: fillTemplate(dictionary(locale).metaCategory, { name: category.nameUk }),
    robots: robotsMeta(verdict),
    alternates: {
      canonical: `${siteUrl()}${verdict.canonicalPath}`,
      // hreflang stays on the bare category in every locale: the alternates
      // answer "this page in another language", and a facet combination is not
      // a page that has a counterpart worth pointing at.
      languages: localeAlternates(`category/${slug}`, siteUrl()),
    },
  };
}

export default async function CategoryPage(props: {
  params: Promise<{ locale: string; slug: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ locale, slug }, rawParams] = await Promise.all([props.params, props.searchParams]);
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);

  const category = await categoryBySlug(slug, l);
  if (!category) notFound();

  const state = parseCatalogState(rawParams);
  const basePath = localePath(l, `category/${category.slug}`);

  const tree = await categoryTree(l);
  // A category of spare parts lists its spare parts. Goods and parts still do
  // not mix (contract §4) — but filtering a parts category down to "goods only"
  // listed nothing under a menu entry that promised four (QA H3).
  const spareOnly = findCategoryNode(tree, category.id)?.spareOnly ?? false;

  const [outcome, rate] = await Promise.all([
    searchProducts(
      searchClient(),
      // Everything under this category, not only positions filed exactly at it:
      // a parent category that listed nothing would be a dead end in the menu.
      toSearchQuery(state, PER_PAGE, {
        categoryPath: undefined,
        categoryPathPrefix: category.path,
        ...(spareOnly ? { spareParts: true } : {}),
      })
    ),
    getEurRate(prisma),
  ]);

  const lastPage = pageOutOfRange(state.page, outcome.total, PER_PAGE);
  if (lastPage !== null) redirect(catalogHref(withPage(state, lastPage), basePath));

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 24px" }}>
      <MarketingEvent event={listingEvent(basePath, outcome.hits, Number(rate), l, state.q)} />
      <Breadcrumb trail={category.trail} current={category.nameUk} locale={l} />
      <h1 style={{ font: "600 30px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 6 }}>
        {category.nameUk}
      </h1>
      <p style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 65%,transparent)", marginBottom: 28 }}>
        {t.indicativePrice}
      </p>
      <div style={{ marginBottom: 24 }}>
        <SearchBox locale={l} defaultValue={""} />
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
          <CategoryNav tree={tree} activeSlug={category.slug} locale={l} />
        </div>
        <div style={{ flex: 1, minWidth: 320 }}>
          <CatalogResults state={state} outcome={outcome} rate={Number(rate)} basePath={basePath} locale={l} />
        </div>
      </div>
    </main>
  );
}
