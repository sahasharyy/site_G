import type { Metadata } from "next";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { searchClient, parseCatalogState, toSearchQuery, searchProducts } from "@/lib/search";
import type { RawSearchParams } from "@/lib/search";
import { CatalogResults, CategoryNav } from "@/components/catalog-view";
import { categoryTree } from "@/lib/catalog-tree";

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

export const metadata: Metadata = {
  title: "Каталог",
  description: "Каталог сантехнічних систем Geberit.",
};

export default async function CatalogPage(props: { searchParams: Promise<RawSearchParams> }) {
  const state = parseCatalogState(await props.searchParams);

  const [outcome, rate, tree] = await Promise.all([
    searchProducts(searchClient(), toSearchQuery(state, PER_PAGE)),
    getEurRate(prisma),
    categoryTree(),
  ]);

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 24px" }}>
      <h1 style={{ font: "600 30px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 6 }}>
        {state.cat ?? (state.q ? `Пошук: ${state.q}` : "Каталог")}
      </h1>
      <p
        style={{
          fontSize: 12,
          color: "color-mix(in srgb,var(--color-text) 55%,transparent)",
          marginBottom: 28,
        }}
      >
        Ціни орієнтовні і фіксуються в момент виставлення рахунку.
      </p>
      <div style={{ display: "flex", gap: 32, alignItems: "flex-start", flexWrap: "wrap" }}>
        <div style={{ width: 240, flex: "none" }}>
          <CategoryNav tree={tree} />
        </div>
        <div style={{ flex: 1, minWidth: 320 }}>
          <CatalogResults state={state} outcome={outcome} rate={Number(rate)} />
        </div>
      </div>
    </main>
  );
}
