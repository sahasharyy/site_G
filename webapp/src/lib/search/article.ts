/**
 * Article handling for search (CLAUDE.md, "Інваріанти пошуку та URL").
 *
 * Search by article has to work whatever the customer types:
 * `115.770.SI.5`, `115770SI5`, `115 770 si 5` and `115-770-SI-5` are one
 * position. The same normalisation runs at index time and at query time —
 * anything else and the two drift apart the first time one of them changes.
 */

/** Dots, dashes and spaces removed, upper case. */
export function normalizeArticleQuery(input: string): string {
  return input.replace(/[.\-\s_/]/g, "").toUpperCase();
}

/**
 * Does this query look like someone reaching for a part number?
 *
 * Deliberately loose: mostly digits, at least four of them, and nothing that
 * reads as a word. A false positive costs an extra exact-match lookup that
 * returns nothing; a false negative loses the guarantee that an exact article
 * ranks first, which is the one thing this site must not get wrong.
 */
export function looksLikeArticle(query: string): boolean {
  const normalized = normalizeArticleQuery(query);
  if (normalized.length < 4) return false;
  const digits = (normalized.match(/\d/g) ?? []).length;
  return digits >= 4 && digits / normalized.length >= 0.5;
}

/**
 * The key colour variants of one product share.
 *
 * Geberit encodes the finish in the tail: `115.770.SI.5` is white/chrome and
 * `115.770.KJ.1` the matt black of the same plate. The first two groups
 * identify the product; the rest identifies the finish. Articles that do not
 * follow the pattern group only with themselves, which is the safe default —
 * over-grouping hides real products from a listing.
 */
export function articleVariantGroup(article: string): string {
  const parts = article.split(".");
  if (parts.length >= 3) return parts.slice(0, 2).join(".");
  return article;
}

/**
 * Does this token read as a word rather than part of a code?
 *
 * `Sigma20` and `клавіша` are words; `si`, `5` and `115.770.KK.1` are not. The
 * distinction is what separates one article written with spaces from a query
 * that happens to contain an article.
 */
function isWordy(token: string): boolean {
  if (token.length < 4) return false;
  const letters = (token.match(/\p{L}/gu) ?? []).length;
  return letters / token.length >= 0.6;
}

/**
 * Is the entire query one article, however it is spaced?
 *
 * `115 770 si 5` is — every token is a fragment of a code. `Sigma20 115.770.KK.1`
 * is not: normalising the whole thing would produce `SIGMA20115770KK1`, which
 * matches nothing, and the text search would never run.
 */
export function isPureArticleQuery(query: string): boolean {
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  if (tokens.some(isWordy)) return false;
  return looksLikeArticle(query);
}

/**
 * Pull an article out of a query that also contains words.
 *
 * "Sigma20 115.770.KK.1" is how people actually paste from a quote or a
 * drawing: the name they recognise plus the code they were given. Treating the
 * whole string as text loses the exactness guarantee — relevance will happily
 * rank a different finish first because its name matched better. Treating the
 * whole string as an article finds nothing. So the article is extracted and
 * used for the exact lookup, while the full string still drives the text search.
 *
 * Returns null when no token looks like a part number.
 */
export function extractArticleToken(query: string): string | null {
  const trimmed = query.trim();
  if (trimmed === "") return null;

  // One article written with spaces — `115 770 si 5` — has to be recognised
  // before splitting, or it falls apart into four tokens none of which is an
  // article on its own.
  if (isPureArticleQuery(trimmed)) return trimmed;

  // Longest article-looking token wins: "115.770.KK.1" beats a stray "20".
  const candidates = trimmed.split(/\s+/).filter(looksLikeArticle).sort((a, b) => b.length - a.length);
  return candidates[0] ?? null;
}
