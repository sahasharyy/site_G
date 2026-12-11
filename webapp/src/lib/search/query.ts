/**
 * Querying the catalogue (B2).
 *
 * Two rules shape everything here.
 *
 * **An exact article always ranks first.** A customer who types a part number
 * wants that part, not the one whose description happens to mention it. An
 * article-looking query therefore gets its own filtered lookup on the
 * normalised article, and the result is both reported separately as
 * `exactMatch` and placed at the head of the hits.
 *
 * Honest note on that last step: with the current index it changes no observed
 * ordering. Meilisearch requires every query word to match and ranks exactness
 * highly, so a full article is selective enough to come first on its own —
 * mutation-testing the promotion away leaves every test passing. It is kept
 * because the invariant must not depend on ranking-rule defaults that B2 tuning,
 * an added `sort`, or a Meilisearch upgrade could quietly change; and because
 * `exactMatch` itself is load-bearing, being what the interface shows as "this
 * is the part you asked for". If you are looking for the code that makes the
 * article search work, it is the normalisation and the typo-tolerance settings,
 * not this line.
 *
 * **An empty result is never a dead end** (CLAUDE.md). When a query returns
 * nothing, the same query is retried without the facets, and then — for an
 * article — against its variant group, so the answer is "not in that colour,
 * but here is the product" rather than a blank page.
 */

import type { Meilisearch } from "meilisearch";
import { PRODUCTS_INDEX } from "./client";
import type { ProductDocument } from "./documents";
import {
  articleVariantGroup,
  extractArticleToken,
  isPureArticleQuery,
  looksLikeArticle,
  normalizeArticleQuery,
} from "./article";

export type SortOrder = "relevance" | "price_asc" | "price_desc" | "name";

export interface SearchQuery {
  q?: string;
  /** Exactly this category. */
  categoryPath?: string;
  /**
   * This category and everything beneath it.
   *
   * A parent category that listed only the positions filed exactly at it would
   * be a dead end in the menu — most of a tree's products hang off its leaves.
   */
  categoryPathPrefix?: string;
  collection?: string;
  color?: string[];
  material?: string[];
  mountingType?: string[];
  actuationType?: string[];
  inStock?: boolean;
  priceEurMin?: number;
  priceEurMax?: number;
  /**
   * Spare parts and finished goods are searched differently and are not mixed
   * by default (contract §5). `false` shows goods, `true` shows only parts.
   */
  spareParts?: boolean;
  /** Collapse colour variants to one tile. Listings yes, article search no. */
  groupVariants?: boolean;
  sort?: SortOrder;
  page?: number;
  perPage?: number;
}

export type Fallback = "none" | "filters_dropped" | "variant_group";

export interface SearchOutcome {
  hits: ProductDocument[];
  total: number;
  page: number;
  perPage: number;
  facets: Record<string, Record<string, number>>;
  /** The position whose article the query matched exactly, if any. */
  exactMatch: ProductDocument | null;
  /** Which widening, if any, produced these hits. */
  fallback: Fallback;
}

const FACETS = ["collection", "color", "material", "mounting_type", "actuation_type", "categoryPath", "isSparePart"];

const SORT: Record<SortOrder, string[] | undefined> = {
  relevance: undefined,
  price_asc: ["priceEur:asc"],
  price_desc: ["priceEur:desc"],
  name: ["name_uk:asc"],
};

/**
 * A value as a Meilisearch filter string literal.
 *
 * Backslashes are escaped first, then quotes. Escaping quotes alone let a
 * value ending in a backslash escape the escape: `x\" OR isSparePart = true`
 * closed the literal and rewrote the filter (security review — it answered
 * 500, but the filter was no longer ours).
 */
export function quoteFilterValue(v: string): string {
  return `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
const quote = quoteFilterValue;

/** Facet clauses. Several values of one facet are OR-ed, different facets AND-ed. */
function buildFilter(query: SearchQuery): string[] {
  const clauses: string[] = [];
  const anyOf = (field: string, values?: string[]) => {
    if (values && values.length > 0) {
      clauses.push(`(${values.map((v) => `${field} = ${quote(v)}`).join(" OR ")})`);
    }
  };

  // Always present: goods and spare parts do not mix unless asked.
  clauses.push(`isSparePart = ${query.spareParts === true}`);

  if (query.categoryPath) clauses.push(`categoryPath = ${quote(query.categoryPath)}`);
  if (query.categoryPathPrefix) clauses.push(categoryPrefixClause(query.categoryPathPrefix));
  if (query.collection) clauses.push(`collection = ${quote(query.collection)}`);
  anyOf("color", query.color);
  anyOf("material", query.material);
  anyOf("mounting_type", query.mountingType);
  anyOf("actuation_type", query.actuationType);
  if (query.inStock) clauses.push("inStock = true");
  if (query.priceEurMin !== undefined) clauses.push(`priceEur >= ${query.priceEurMin}`);
  if (query.priceEurMax !== undefined) clauses.push(`priceEur <= ${query.priceEurMax}`);

  return clauses;
}

/**
 * A category and its descendants.
 *
 * Paths are `Parent/Child/Grandchild`, so the subtree is the category itself
 * plus anything prefixed with it and a separator. The separator matters:
 * without it "Труби" would also capture "Труби та фітинги", a different branch.
 */
function categoryPrefixClause(path: string): string {
  return `(categoryPath = ${quote(path)} OR categoryPath STARTS WITH ${quote(path + "/")})`;
}

/** The clauses that survive when a query returns nothing: category and kind only. */
function essentialFilter(query: SearchQuery): string[] {
  const clauses = [`isSparePart = ${query.spareParts === true}`];
  if (query.categoryPath) clauses.push(`categoryPath = ${quote(query.categoryPath)}`);
  if (query.categoryPathPrefix) clauses.push(categoryPrefixClause(query.categoryPathPrefix));
  return clauses;
}

/**
 * Find the position whose article is exactly what was typed, in any of the four
 * written forms. Returns null for anything that does not look like an article.
 */
export async function findByArticle(
  client: Meilisearch,
  input: string,
  indexName: string = PRODUCTS_INDEX
): Promise<ProductDocument | null> {
  if (!looksLikeArticle(input)) return null;
  const normalized = normalizeArticleQuery(input);
  const r = await client.index<ProductDocument>(indexName).search("", {
    filter: `articleNormalized = ${quote(normalized)}`,
    limit: 1,
  });
  return r.hits[0] ?? null;
}

export async function searchProducts(
  client: Meilisearch,
  query: SearchQuery,
  indexName: string = PRODUCTS_INDEX
): Promise<SearchOutcome> {
  const index = client.index<ProductDocument>(indexName);
  const page = Math.max(1, query.page ?? 1);
  const perPage = Math.min(100, Math.max(1, query.perPage ?? 24));
  const q = (query.q ?? "").trim();

  // An article-shaped query is normalised before it is sent, so `115 770 si 5`
  // and `115-770-SI-5` hit the same indexed term.
  const isArticleQuery = q !== "" && isPureArticleQuery(q);
  const searchTerm = isArticleQuery ? normalizeArticleQuery(q) : q;

  // A mixed query — "Sigma20 115.770.KK.1" — still searches as text, but the
  // article inside it is looked up exactly and promoted.
  const articleToken = q === "" ? null : extractArticleToken(q);
  const exactMatch = articleToken ? await findByArticle(client, articleToken, indexName) : null;

  // A *partial* article names the product, not the finish: "115770" cannot mean
  // white/chrome rather than matt black, because the customer has not typed the
  // part that distinguishes them. So it collapses to one result per variant
  // group, ordered by article, which also makes the order deterministic —
  // relevance scoring has nothing to say between equal prefix matches, and an
  // arbitrary order would reshuffle under pagination.
  const partialArticle = isArticleQuery && !exactMatch;

  const common = {
    facets: FACETS,
    sort: partialArticle ? ["article:asc"] : SORT[query.sort ?? "relevance"],
    // Grouping is off for an exact article query: someone asking for one finish
    // by its full part number must not be handed a different finish instead.
    ...((query.groupVariants && !isArticleQuery) || partialArticle ? { distinct: "variantGroup" } : {}),
  };

  const run = async (filter: string[], limit: number, offset: number) =>
    index.search(searchTerm, { ...common, filter: filter.join(" AND "), limit, offset });

  let fallback: Fallback = "none";
  let result = await run(buildFilter(query), perPage, (page - 1) * perPage);

  // Nothing found: widen rather than show a blank page.
  if (result.hits.length === 0 && page === 1) {
    const dropped = await run(essentialFilter(query), perPage, 0);
    if (dropped.hits.length > 0) {
      result = dropped;
      fallback = "filters_dropped";
    } else if (isArticleQuery) {
      // "Not that article, but here is the product it belongs to."
      const group = articleVariantGroup(q.replace(/\s/g, ""));
      const byGroup = await index.search("", {
        ...common,
        filter: `variantGroup = ${quote(group)}`,
        limit: perPage,
      });
      if (byGroup.hits.length > 0) {
        result = byGroup;
        fallback = "variant_group";
      }
    }
  }

  // The exact match leads, and is not repeated further down.
  let hits = result.hits;
  if (exactMatch) {
    hits = [exactMatch, ...hits.filter((h) => h.id !== exactMatch.id)].slice(0, perPage);
  }

  return {
    hits,
    total: result.estimatedTotalHits ?? hits.length,
    page,
    perPage,
    facets: result.facetDistribution ?? {},
    exactMatch,
    fallback,
  };
}
