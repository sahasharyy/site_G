/**
 * Turning the cart cookie into something renderable: real products, at today's
 * prices (C5).
 *
 * Shared by the cart page and by the request submission, so what a customer
 * sees and what is written to the request are produced by the same code rather
 * than by two that have to be kept in step.
 */

import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { resolvePrice } from "@/lib/pricing";
import { pickTranslation, type Locale } from "@/lib/locale";
import type { CartLine } from "./cookie";

export interface ResolvedLine {
  productId: string;
  article: string;
  slug: string;
  name: string;
  qty: number;
  /** Unit price, EUR, VAT included. */
  unitEur: string;
  /** Unit price in hryvnia at today's rate. */
  unitUah: string;
  /** Line total, hryvnia. */
  lineUah: string;
  lineEur: string;
  image: string | null;
}

export interface ResolvedCart {
  lines: ResolvedLine[];
  /** Articles in the cookie that no longer resolve to a published product. */
  dropped: string[];
  totalUah: string;
  totalEur: string;
  totalQty: number;
}

/**
 * Resolve the cookie's articles against the catalogue.
 *
 * An article that has since been unpublished or removed from the feed is
 * reported in `dropped` rather than silently vanishing: a customer who added
 * something and finds it gone deserves to be told which one, and a manager
 * should not receive a request whose lines quietly changed between the cart and
 * the submit.
 */
export async function resolveCart(cart: CartLine[], locale: Locale = "uk"): Promise<ResolvedCart> {
  if (cart.length === 0) {
    return { lines: [], dropped: [], totalUah: "0.00", totalEur: "0.00", totalQty: 0 };
  }

  const articles = cart.map((l) => l.article);
  const products = await prisma.product.findMany({
    where: { article: { in: articles }, isPublished: true },
    include: {
      priceOverride: true,
      media: { where: { type: "PHOTO" }, orderBy: { sortOrder: "asc" }, take: 1 },
    },
  });

  const translated = new Map<string, string>();
  if (locale !== "uk") {
    const rows = await prisma.translation.findMany({
      where: { locale, field: "name", entityId: { in: products.map((p) => p.id) } },
      select: { entityId: true, value: true },
    });
    for (const r of rows) translated.set(r.entityId, r.value);
  }

  const rate = await getEurRate(prisma);
  const byArticle = new Map(products.map((p) => [p.article, p]));

  const lines: ResolvedLine[] = [];
  const dropped: string[] = [];

  for (const item of cart) {
    const p = byArticle.get(item.article);
    if (!p) {
      dropped.push(item.article);
      continue;
    }
    const price = resolvePrice({
      priceEur: p.priceEur,
      override: p.priceOverride,
      globalRate: rate,
    });
    // Multiplied from the unit price rather than accumulated, and rounded once,
    // so a line of 7 costs seven times the price on the page exactly.
    const lineEur = (Number(price.eur) * item.qty).toFixed(2);
    const lineUah = (Number(price.uah) * item.qty).toFixed(2);

    lines.push({
      productId: p.id,
      article: p.article,
      slug: p.slug,
      name: pickTranslation(
        { uk: p.nameUk, en: translated.get(p.id), ru: translated.get(p.id) },
        locale
      ),
      qty: item.qty,
      unitEur: price.eur,
      unitUah: price.uah,
      lineEur,
      lineUah,
      image: p.media[0]?.url ?? null,
    });
  }

  const totalEur = lines.reduce((s, l) => s + Number(l.lineEur), 0).toFixed(2);
  const totalUah = lines.reduce((s, l) => s + Number(l.lineUah), 0).toFixed(2);

  return {
    lines,
    dropped,
    totalEur,
    totalUah,
    totalQty: lines.reduce((n, l) => n + l.qty, 0),
  };
}
