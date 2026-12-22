/**
 * Which storefront URLs are 404s, decided before the page renders (QA M6).
 *
 * `notFound()` thrown from a page that sits directly under a root layout — and
 * every storefront page sits under `[locale]`, which is one — is rendered by
 * Next 16 as an empty HTML shell, the not-found page then drawn in the browser
 * by JavaScript. Without JavaScript, and for anything that reads the HTML, a
 * missing product was a blank page. An URL that matches no route at all is
 * different: `global-not-found.tsx` renders it on the server, fully.
 *
 * So the proxy asks these questions first and rewrites a miss to a path no
 * route matches. The pages keep their own `notFound()` as a fallback.
 */

import type { PrismaClient } from "@/generated/prisma/client";
import { isLocale, DEFAULT_LOCALE, type Locale } from "./locale";

/** First segments that are not a language and belong to something else. */
const RESERVED = new Set(["admin", "api", "_next", "media", "sitemap", "robots.txt", "llms.txt", "marketing.js", "feeds", "favicon.ico"]);

/** A path under the locale that no route matches — global-not-found renders it. */
export function notFoundRewritePath(locale: Locale): string {
  return `/${locale}/__not-found__/_`;
}

/**
 * The locale to render a 404 in, or null when the path is not a known miss.
 * Only shapes that are cheap to decide: an unknown first segment, an unknown
 * product slug, an unknown category slug.
 */
export async function storefrontMiss(
  db: Pick<PrismaClient, "product" | "category">,
  pathname: string
): Promise<Locale | null> {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length === 0) return null;
  const [first, kind, slug, ...rest] = segments;

  if (!isLocale(first)) return RESERVED.has(first) ? null : DEFAULT_LOCALE;
  if (rest.length > 0 || !slug) return null;

  if (kind === "product") {
    const p = await db.product.findFirst({ where: { slug, isPublished: true }, select: { id: true } });
    return p ? null : first;
  }
  if (kind === "category") {
    const c = await db.category.findUnique({ where: { slug }, select: { id: true } });
    return c ? null : first;
  }
  return null;
}
