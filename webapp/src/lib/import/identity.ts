/**
 * Article normalisation and slug generation (contract §3).
 *
 * Both are computed on our side and never supplied by a feed.
 */

/**
 * The searchable form of an article: dots, dashes and spaces removed, upper
 * case. `115.770.SI.5`, `115770SI5`, `115 770 si 5` and `115-770-SI-5` all
 * collapse to `115770SI5`, which is what makes an article findable however the
 * customer happens to type it.
 */
export function normalizeArticle(article: string): string {
  return article.replace(/[.\-\s]/g, "").toUpperCase();
}

/** Transliteration for slugs. Cyrillic in a URL is legal but unreadable when escaped. */
const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z",
  и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh",
  щ: "shch", ь: "", ю: "iu", я: "ia", ъ: "", ы: "y", э: "e", ё: "e",
};

function transliterate(s: string): string {
  return s
    .toLowerCase()
    .split("")
    .map((ch) => (ch in TRANSLIT ? TRANSLIT[ch] : ch))
    .join("");
}

/**
 * Build the slug for a position, from its article and name.
 *
 * Called **once**, when the article first appears. It is never recomputed: a
 * product being renamed must not change its URL, and a deliberate change of
 * slug obliges a 301 (contract §3). The article leads so that the URL stays
 * recognisable and unique even when two positions share a name.
 */
export function buildProductSlug(article: string, nameUk: string, maxNameWords = 4): string {
  const articlePart = transliterate(article)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const namePart = transliterate(nameUk)
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1 && w !== "geberit")
    .slice(0, maxNameWords)
    .join("-");

  return [articlePart, namePart].filter(Boolean).join("-").replace(/-+/g, "-");
}

/** Slug for a category level, from its Ukrainian name. */
export function buildCategorySlug(nameUk: string): string {
  return transliterate(nameUk)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** Ensure a slug is unique by appending -2, -3, … only when it is already taken. */
export function disambiguate(slug: string, taken: Set<string>): string {
  if (!taken.has(slug)) return slug;
  let n = 2;
  while (taken.has(`${slug}-${n}`)) n++;
  return `${slug}-${n}`;
}
