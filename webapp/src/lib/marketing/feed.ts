/**
 * Product feeds: RSS 2.0 with Google's `g:` fields, for Merchant Center
 * (Shopping, Performance Max, dynamic remarketing) and for Meta's catalogue.
 *
 * Two outputs, not one, because the two disagree on availability: Google takes
 * `in_stock` / `out_of_stock` / `backorder`, Meta documents `in stock` and
 * `out of stock`. An item's `id` is the article, verbatim — the same `id` the
 * events carry, which is what lets an advertisement show the product a
 * visitor looked at.
 *
 * Every figure comes from where the product page takes it (resolvePrice,
 * availabilityOf): the platforms compare the feed with the page and disapprove
 * a product when they differ.
 */

import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { resolvePrice } from "@/lib/pricing";
import { availabilityOf, type Availability } from "@/lib/product-page";
import { imageSource } from "@/lib/media/urls";
import { isWebUrl } from "@/lib/import/validate";
import { dictionary, localePath, type Locale } from "@/lib/locale";
import { siteUrl } from "@/lib/site";

export type FeedTarget = "google" | "meta";

export interface FeedItem {
  article: string;
  title: string;
  description: string;
  link: string;
  images: string[];
  uah: string;
  availability: Availability;
  categoryPath: string | null;
  collection: string | null;
  isSparePart: boolean;
}

/** Text for XML: markup escaped, and the control characters XML 1.0 forbids dropped. */
export function xmlText(value: string): string {
  return Array.from(value)
    .filter((ch) => {
      const c = ch.codePointAt(0)!;
      return c === 9 || c === 10 || c === 13 || (c >= 32 && !(c >= 0xd800 && c <= 0xdfff) && c !== 0xfffe && c !== 0xffff);
    })
    .join("")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * What a platform is told about stock.
 *
 * Google requires a date with `backorder` and wants it on the page too; the
 * product page shows the same `eta`. Without a date, or with one that has
 * passed, the honest answer is "out of stock".
 */
export function feedAvailability(a: Availability, target: FeedTarget, now: Date): { value: string; date?: string } {
  if (a.kind === "in_stock") return { value: target === "google" ? "in_stock" : "in stock" };
  if (target === "google" && a.eta && a.eta.getTime() > now.getTime()) {
    return { value: "backorder", date: `${a.eta.toISOString().slice(0, 10)}T00:00+0000` };
  }
  return { value: target === "google" ? "out_of_stock" : "out of stock" };
}

export function renderFeed(items: FeedItem[], target: FeedTarget, opts: { title: string; link: string; now: Date }): string {
  const tag = (name: string, value: string) => `<${name}>${xmlText(value)}</${name}>`;
  const entries = items.map((i) => {
    const stock = feedAvailability(i.availability, target, opts.now);
    return [
      "<item>",
      tag("g:id", i.article),
      tag("g:title", i.title.slice(0, 150)),
      tag("g:description", i.description.slice(0, 5000)),
      tag("g:link", i.link),
      tag("g:image_link", i.images[0]),
      ...i.images.slice(1, 11).map((src) => tag("g:additional_image_link", src)),
      tag("g:availability", stock.value),
      ...(stock.date ? [tag("g:availability_date", stock.date)] : []),
      tag("g:price", `${i.uah} UAH`),
      tag("g:brand", "Geberit"),
      tag("g:mpn", i.article),
      tag("g:condition", "new"),
      ...(i.categoryPath ? [tag("g:product_type", i.categoryPath.split("/").join(" > "))] : []),
      // For dividing campaigns: by series, and spare parts apart from goods.
      ...(i.collection ? [tag("g:custom_label_0", i.collection)] : []),
      tag("g:custom_label_1", i.isSparePart ? "spare" : "goods"),
      "</item>",
    ].join("");
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel>${tag("title", opts.title)}${tag("link", opts.link)}${tag("description", opts.title)}
${entries.join("\n")}
</channel></rss>
`;
}

/**
 * Positions fit to advertise: published, in production, with a photograph —
 * both platforms refuse an item without one. In English and Russian only
 * positions that have a name in that language: an advertisement in one
 * language leading to a name in another is disapproved.
 */
export async function feedItems(locale: Locale): Promise<{ items: FeedItem[]; skipped: number }> {
  const origin = siteUrl();
  const t = dictionary(locale);
  const [rows, rate, translations] = await Promise.all([
    prisma.product.findMany({
      where: { isPublished: true, lifecycle: "ACTIVE" },
      select: {
        id: true,
        article: true,
        slug: true,
        nameUk: true,
        priceEur: true,
        collection: true,
        isSparePart: true,
        priceOverride: true,
        category: { select: { path: true } },
        stock: { select: { warehouse: true, qty: true, eta: true } },
        media: { where: { type: "PHOTO" }, orderBy: { sortOrder: "asc" } },
        content: { where: { locale }, select: { description: true } },
      },
      orderBy: { article: "asc" },
    }),
    getEurRate(prisma),
    locale === "uk"
      ? Promise.resolve([])
      : prisma.translation.findMany({
          where: { entityType: "PRODUCT", locale, field: "name" },
          select: { entityId: true, value: true },
        }),
  ]);
  const translated = new Map(translations.map((x) => [x.entityId, x.value.trim()]));

  const items: FeedItem[] = [];
  for (const p of rows) {
    const title = locale === "uk" ? p.nameUk : translated.get(p.id);
    const images = p.media
      .map((m) => imageSource(m).src)
      .map((src) => (src.startsWith("/") ? `${origin}${src}` : src))
      .filter(isWebUrl);
    if (!title || images.length === 0) continue;
    items.push({
      article: p.article,
      title,
      // A description is required. Without an editor's text: the facts.
      description:
        p.content[0]?.description?.trim() || `${title}. ${t.article}: ${p.article}.${p.collection ? ` Geberit ${p.collection}.` : ""}`,
      link: `${origin}${localePath(locale, `product/${p.slug}`)}`,
      images,
      uah: resolvePrice({ priceEur: p.priceEur, override: p.priceOverride, globalRate: rate }).uah,
      availability: availabilityOf(p.stock),
      categoryPath: p.category?.path ?? null,
      collection: p.collection,
      isSparePart: p.isSparePart,
    });
  }
  return { items, skipped: rows.length - items.length };
}
