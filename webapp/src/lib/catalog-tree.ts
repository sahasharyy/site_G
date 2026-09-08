/**
 * The category tree, read on the server.
 *
 * Categories come from the `categories` feed as paths — `Інсталяції/Duofix/Для
 * унітаза` — and are stored as a real tree, at most three levels deep. The
 * storefront needs two things from it: the top level for navigation, and one
 * category with its ancestors for a breadcrumb.
 */

import { prisma } from "./db";
import { pickTranslation, type Locale } from "./locale";

export interface CategoryNode {
  id: string;
  slug: string;
  path: string;
  nameUk: string;
  level: number;
  children: CategoryNode[];
  /** Published positions in this category and everything under it. */
  count: number;
}

/**
 * The whole tree with published counts.
 *
 * One query for the categories and one grouped count for the products, rather
 * than a query per node: at three levels and a few dozen categories the tree is
 * small, but a query per node is how a category menu quietly becomes the
 * slowest thing on the page.
 */
export async function categoryTree(locale: Locale = "uk"): Promise<CategoryNode[]> {
  const [categories, counts, translations] = await Promise.all([
    prisma.category.findMany({ orderBy: [{ level: "asc" }, { order: "asc" }, { nameUk: "asc" }] }),
    prisma.product.groupBy({
      by: ["categoryId"],
      where: { isPublished: true, categoryId: { not: null } },
      _count: { _all: true },
    }),
    locale === "uk"
      ? Promise.resolve([])
      : prisma.translation.findMany({
          where: { entityType: "CATEGORY", locale, field: "name" },
          select: { entityId: true, value: true },
        }),
  ]);

  // A missing translation falls back to the Ukrainian name — never to blank.
  const translated = new Map(translations.map((t) => [t.entityId, t.value]));
  const nameOf = (id: string, nameUk: string) =>
    pickTranslation({ uk: nameUk, en: translated.get(id), ru: translated.get(id) }, locale);

  const direct = new Map(counts.map((c) => [c.categoryId, c._count._all]));
  const nodes = new Map<string, CategoryNode>(
    categories.map((c) => [
      c.id,
      {
        id: c.id,
        slug: c.slug,
        path: c.path,
        nameUk: nameOf(c.id, c.nameUk),
        level: c.level,
        children: [],
        count: direct.get(c.id) ?? 0,
      },
    ])
  );

  const roots: CategoryNode[] = [];
  for (const c of categories) {
    const node = nodes.get(c.id)!;
    if (c.parentId && nodes.has(c.parentId)) nodes.get(c.parentId)!.children.push(node);
    else roots.push(node);
  }

  // Roll child counts up, so a parent shows what is reachable beneath it.
  const roll = (n: CategoryNode): number => {
    n.count += n.children.reduce((a, c) => a + roll(c), 0);
    return n.count;
  };
  roots.forEach(roll);

  return roots;
}

/** One category by slug, with its ancestors nearest-last for a breadcrumb. */
export async function categoryBySlug(
  slug: string,
  locale: Locale = "uk"
): Promise<{ id: string; slug: string; path: string; nameUk: string; trail: { slug: string; nameUk: string }[] } | null> {
  const category = await prisma.category.findUnique({ where: { slug } });
  if (!category) return null;

  const translations =
    locale === "uk"
      ? []
      : await prisma.translation.findMany({
          where: { entityType: "CATEGORY", locale, field: "name" },
          select: { entityId: true, value: true },
        });
  const translated = new Map(translations.map((t) => [t.entityId, t.value]));
  const nameOf = (id: string, nameUk: string) =>
    pickTranslation({ uk: nameUk, en: translated.get(id), ru: translated.get(id) }, locale);

  const trail: { slug: string; nameUk: string }[] = [];
  let parentId = category.parentId;
  while (parentId) {
    const parent = await prisma.category.findUnique({
      where: { id: parentId },
      select: { id: true, slug: true, nameUk: true, parentId: true },
    });
    if (!parent) break;
    trail.unshift({ slug: parent.slug, nameUk: nameOf(parent.id, parent.nameUk) });
    parentId = parent.parentId;
  }

  return {
    id: category.id,
    slug: category.slug,
    path: category.path,
    nameUk: nameOf(category.id, category.nameUk),
    trail,
  };
}

/** Every category slug, for the sitemap and for link building. */
export async function allCategorySlugs(): Promise<string[]> {
  const rows = await prisma.category.findMany({ select: { slug: true }, orderBy: { path: "asc" } });
  return rows.map((r) => r.slug);
}
