/** Public origin used to build absolute URLs (canonicals, OG images, sitemap). */
export function siteUrl(): string {
  return (process.env.SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

export const SITE_NAME = "Geberit";
export const SITE_TAGLINE_UA = "Офіційний онлайн-магазин сантехніки Geberit в Україні";
export const SITE_TAGLINE_EN = "Official Geberit sanitary systems online store in Ukraine";
