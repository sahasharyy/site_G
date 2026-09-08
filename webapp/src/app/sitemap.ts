import type { MetadataRoute } from "next";
import { allCategorySlugs } from "@/lib/catalog-tree";
import { allProductSlugs } from "@/lib/product-page";
import { LOCALES, localePath, localeAlternates, type Locale } from "@/lib/locale";
import { siteUrl } from "@/lib/site";
import { sitemapAllows } from "@/lib/seo/indexing";

/**
 * Rendered per request. A sitemap baked at build time would carry the
 * build-time SITE_URL and, worse, the catalogue as it stood at build — every
 * import would leave it stale until the next deploy.
 */
export const dynamic = "force-dynamic";


/**
 * One sitemap per locale (C3), at `/sitemap/uk.xml`, `/sitemap/en.xml`,
 * `/sitemap/ru.xml`.
 *
 * Each contains only its own locale's URLs. Mixing them would tell a crawler
 * that three different pages are the same page, which is the opposite of what
 * `hreflang` is for — and `hreflang` is carried here too, so the alternates are
 * discoverable from the sitemap as well as from the page.
 *
 * Only URLs that are allowed to be indexed appear: locale home, categories and
 * published products. Facet combinations and `?sort=` are not sitemap material
 * — the meta rules in C4 keep them out of the index, and listing them here
 * would invite exactly the crawl of near-duplicates the old site drowned in.
 */

export async function generateSitemaps() {
  return LOCALES.map((id) => ({ id }));
}

export default async function sitemap(props: { id: Promise<string> | string }): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  const locale = (LOCALES as readonly string[]).includes(id) ? (id as Locale) : "uk";
  const origin = siteUrl();

  const [categories, products] = await Promise.all([allCategorySlugs(), allProductSlugs()]);

  const entry = (path: string, priority: number, changeFrequency: "daily" | "weekly" | "monthly") => ({
    url: `${origin}${localePath(locale, path)}`,
    lastModified: new Date(),
    changeFrequency,
    priority,
    alternates: { languages: localeAlternates(path, origin) },
  });

  const entries = [
    entry("", 1, "weekly"),
    entry("catalog", 0.9, "daily"),
    ...categories.map((slug) => entry(`category/${slug}`, 0.8, "weekly")),
    ...products.map((slug) => entry(`product/${slug}`, 0.7, "weekly")),
  ];

  // The C4 policy has the last word rather than the shape of the list above.
  // Nothing here is expected to be dropped today; the filter is what stops a
  // later "just add the popular filters to the sitemap" from contradicting the
  // noindex the page itself will still be serving.
  return entries.filter((e) => sitemapAllows(e.url.slice(origin.length)));
}
