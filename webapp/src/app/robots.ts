import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/locale";
import { siteUrl } from "@/lib/site";

/**
 * Rendered per request, not baked at build time: SITE_URL is a deployment
 * setting, and a robots.txt built with the wrong origin advertises sitemaps
 * that do not exist.
 */
export const dynamic = "force-dynamic";


/**
 * The admin panel and the API are not for crawlers. Everything else is —
 * which is the entire point of the rewrite.
 */
export default function robots(): MetadataRoute.Robots {
  const origin = siteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api"] },
    sitemap: LOCALES.map((l) => `${origin}/sitemap/${l}.xml`),
  };
}
