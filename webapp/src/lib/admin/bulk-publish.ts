/**
 * Publishing many positions at once.
 *
 * A freshly imported position is hidden until someone has looked at it, and
 * with four thousand of them "one at a time" is not a way to open a shop.
 *
 * Two kinds of hidden position are left alone, because showing them would be a
 * mistake rather than a decision: one that is missing from the latest feed (the
 * contract takes it off the storefront, §2), and one with no category (a data
 * gap — nothing in the navigation leads to it). Either can still be published
 * by hand from its own page.
 *
 * What the database cannot tell apart is "never published" and "hidden by a
 * person". Both are `isPublished = false`, so the confirmation screen says so.
 */

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { normalizeArticle } from "@/lib/import";

/** What the admin catalogue's search box matches: article or Ukrainian name. */
export function catalogSearchWhere(q: string): Prisma.ProductWhereInput {
  if (!q) return {};
  const byName: Prisma.ProductWhereInput = { nameUk: { contains: q, mode: "insensitive" } };
  // "-" normalises to nothing, and `contains: ""` matches the whole catalogue.
  const normalized = normalizeArticle(q);
  return normalized ? { OR: [{ articleNormalized: { contains: normalized } }, byName] } : byName;
}

const publishable = (q: string): Prisma.ProductWhereInput => ({
  AND: [catalogSearchWhere(q), { isPublished: false, missingInFeed: false, categoryId: { not: null } }],
});

export interface BulkPublishPlan {
  /** Hidden positions that would be published. */
  ready: number;
  /** Left hidden: absent from the latest feed. */
  missing: number;
  /** Left hidden: in the feed, but with no category. */
  uncategorised: number;
}

export async function planBulkPublish(prisma: PrismaClient, q = ""): Promise<BulkPublishPlan> {
  const hidden = (extra: Prisma.ProductWhereInput) =>
    prisma.product.count({ where: { AND: [catalogSearchWhere(q), { isPublished: false }, extra] } });
  const [ready, missing, uncategorised] = await Promise.all([
    prisma.product.count({ where: publishable(q) }),
    hidden({ missingInFeed: true }),
    hidden({ missingInFeed: false, categoryId: null }),
  ]);
  return { ready, missing, uncategorised };
}

class CountChanged extends Error {}

/**
 * Publish them, provided there are still exactly as many as the person agreed
 * to. If an import or a colleague changed the number in between, nothing is
 * published and the answer is false: they confirm the new number instead.
 */
export async function publishHidden(prisma: PrismaClient, q: string, expected: number): Promise<boolean> {
  try {
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.product.updateMany({ where: publishable(q), data: { isPublished: true } });
      if (count !== expected) throw new CountChanged();
    });
    return true;
  } catch (error) {
    if (error instanceof CountChanged) return false;
    throw error;
  }
}
