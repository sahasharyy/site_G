import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { searchClient, parseCatalogState, toSearchQuery, searchProducts } from "@/lib/search";
import type { RawSearchParams } from "@/lib/search";
import { categoryBySlug, categoryTree } from "@/lib/catalog-tree";
import { CatalogResults, CategoryNav, Breadcrumb } from "@/components/catalog-view";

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

export async function generateMetadata(props: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await props.params;
  const category = await categoryBySlug(slug);
  if (!category) return { title: "Категорію не знайдено" };
  return {
    title: category.nameUk,
    description: `${category.nameUk} — сантехнічні системи Geberit.`,
  };
}

export default async function CategoryPage(props: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<RawSearchParams>;
}) {
  const [{ slug }, rawParams] = await Promise.all([props.params, props.searchParams]);

  const category = await categoryBySlug(slug);
  if (!category) notFound();

  const state = parseCatalogState(rawParams);
  const basePath = `/category/${category.slug}`;

  const [outcome, rate, tree] = await Promise.all([
    searchProducts(
      searchClient(),
      // Everything under this category, not only positions filed exactly at it:
      // a parent category that listed nothing would be a dead end in the menu.
      toSearchQuery(state, PER_PAGE, { categoryPath: undefined, categoryPathPrefix: category.path })
    ),
    getEurRate(prisma),
    categoryTree(),
  ]);

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 24px" }}>
      <Breadcrumb trail={category.trail} current={category.nameUk} />
      <h1 style={{ font: "600 30px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 6 }}>
        {category.nameUk}
      </h1>
      <p style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 28 }}>
        Ціни орієнтовні і фіксуються в момент виставлення рахунку.
      </p>

      <div style={{ display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ width: 240, flex: "none" }}>
          <CategoryNav tree={tree} activeSlug={category.slug} />
        </div>
        <div style={{ flex: 1, minWidth: 320 }}>
          <CatalogResults state={state} outcome={outcome} rate={Number(rate)} basePath={basePath} />
        </div>
      </div>
    </main>
  );
}
