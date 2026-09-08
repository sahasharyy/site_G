/**
 * Everything one product page needs, in one place (C2).
 *
 * Read on the server. The page is a projection of the database rather than the
 * search index: the index carries what a listing needs, and a detail page needs
 * the attributes, the media and the successor link that a document deliberately
 * does not.
 */

import { prisma } from "./db";
import { resolvePrice, type ResolvedPrice } from "./pricing";
import { getEurRate } from "./settings";
import { NUMERIC_ATTRIBUTES, COMPATIBILITY_KEY } from "./import/dictionaries";

/**
 * The three states the contract distinguishes, and nothing else.
 *
 * `transit` is not "in stock". It is the honest answer to "can I have it
 * today" — no, but it is on its way — and it is the state a customer most needs
 * separated from the other two.
 */
export type Availability =
  | { kind: "in_stock"; qty: number }
  | { kind: "in_transit"; qty: number; eta: Date | null }
  | { kind: "on_order"; eta: Date | null };

export interface ProductAttribute {
  key: string;
  value: string;
  unit: string | null;
}

export interface RelatedArticle {
  article: string;
  slug: string;
  nameUk: string;
}

export interface ProductPageData {
  id: string;
  article: string;
  slug: string;
  nameUk: string;
  collection: string | null;
  isSparePart: boolean;
  unit: string;
  lifecycle: "ACTIVE" | "DISCONTINUED" | "REPLACED";
  category: { slug: string; nameUk: string; trail: { slug: string; nameUk: string }[] } | null;
  availability: Availability;
  price: ResolvedPrice;
  /** Facet and free attributes, in a stable order. */
  specs: ProductAttribute[];
  /** Numeric attributes, kept apart so they can be shown as a dimensions table. */
  dimensions: ProductAttribute[];
  photos: { url: string; type: string }[];
  documents: { url: string; type: string }[];
  description: string | null;
  /** Present when `lifecycle = REPLACED` and the successor is published. */
  successor: RelatedArticle | null;
  /** Positions this one is compatible with — the graph from `compatible_with`. */
  compatibleWith: RelatedArticle[];
}

function availabilityOf(stock: { warehouse: string; qty: number; eta: Date | null }[]): Availability {
  const kyiv = stock.find((s) => s.warehouse === "KYIV");
  const transit = stock.find((s) => s.warehouse === "TRANSIT");
  if ((kyiv?.qty ?? 0) > 0) return { kind: "in_stock", qty: kyiv!.qty };
  if ((transit?.qty ?? 0) > 0)
    return { kind: "in_transit", qty: transit!.qty, eta: transit?.eta ?? kyiv?.eta ?? null };
  return { kind: "on_order", eta: kyiv?.eta ?? transit?.eta ?? null };
}

/** Resolve a set of articles to linkable positions, published ones only. */
async function resolveArticles(articles: string[]): Promise<RelatedArticle[]> {
  if (articles.length === 0) return [];
  const rows = await prisma.product.findMany({
    where: { article: { in: articles }, isPublished: true },
    select: { article: true, slug: true, nameUk: true },
    orderBy: { article: "asc" },
  });
  return rows;
}

/**
 * Load a product by slug.
 *
 * Returns null only when there is nothing to show: no such slug, or a position
 * that is not published. A **discontinued or replaced position is not that** —
 * it is published, it has a page, and that page is where a customer who
 * followed an old link or an old quote finds out what replaced it. Answering
 * 404 there loses both the visitor and the accumulated link.
 */
export async function productBySlug(slug: string): Promise<ProductPageData | null> {
  const p = await prisma.product.findUnique({
    where: { slug },
    include: {
      category: { select: { slug: true, nameUk: true, parentId: true } },
      stock: true,
      attributes: { orderBy: [{ key: "asc" }, { value: "asc" }] },
      media: { orderBy: { sortOrder: "asc" } },
      content: true,
      priceOverride: true,
    },
  });
  if (!p || !p.isPublished) return null;

  const trail: { slug: string; nameUk: string }[] = [];
  let parentId = p.category?.parentId ?? null;
  while (parentId) {
    const parent = await prisma.category.findUnique({
      where: { id: parentId },
      select: { slug: true, nameUk: true, parentId: true },
    });
    if (!parent) break;
    trail.unshift({ slug: parent.slug, nameUk: parent.nameUk });
    parentId = parent.parentId;
  }

  const rate = await getEurRate(prisma);
  const price = resolvePrice({ priceEur: p.priceEur, override: p.priceOverride, globalRate: rate });

  const compatibleArticles = p.attributes.filter((a) => a.key === COMPATIBILITY_KEY).map((a) => a.value);
  const [successorRows, compatibleWith] = await Promise.all([
    p.replacedByArticle ? resolveArticles([p.replacedByArticle]) : Promise.resolve([]),
    resolveArticles(compatibleArticles),
  ]);

  const isNumeric = (key: string) => key in NUMERIC_ATTRIBUTES;

  return {
    id: p.id,
    article: p.article,
    slug: p.slug,
    nameUk: p.nameUk,
    collection: p.collection,
    isSparePart: p.isSparePart,
    unit: p.unit,
    lifecycle: p.lifecycle,
    category: p.category ? { slug: p.category.slug, nameUk: p.category.nameUk, trail } : null,
    availability: availabilityOf(p.stock),
    price,
    specs: p.attributes
      .filter((a) => a.key !== COMPATIBILITY_KEY && !isNumeric(a.key))
      .map((a) => ({ key: a.key, value: a.value, unit: a.unit })),
    dimensions: p.attributes
      .filter((a) => isNumeric(a.key))
      .map((a) => ({ key: a.key, value: a.value, unit: a.unit })),
    photos: p.media.filter((m) => m.type === "PHOTO" || m.type === "SCHEME").map((m) => ({ url: m.url, type: m.type })),
    documents: p.media
      .filter((m) => m.type === "MANUAL" || m.type === "DATASHEET")
      .map((m) => ({ url: m.url, type: m.type })),
    description: p.content.find((c) => c.locale === "uk")?.description ?? null,
    successor: successorRows[0] ?? null,
    compatibleWith,
  };
}

/** Published slugs, for the sitemap. */
export async function allProductSlugs(): Promise<string[]> {
  const rows = await prisma.product.findMany({
    where: { isPublished: true },
    select: { slug: true },
    orderBy: { article: "asc" },
  });
  return rows.map((r) => r.slug);
}
