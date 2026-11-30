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
  /** Published goods (not spare parts) in this category and everything under it. */
  goods: number;
  /** Published spare parts in this category and everything under it. */
  spare: number;
  /**
   * What the category's own page lists by default, and so the number its link
   * shows: its goods — or, in a category holding only spare parts, its parts.
   *
   * Goods and spare parts do not mix in a listing (contract §4), and a menu
   * that said "Запчастини 4" over a page listing none was the QA finding.
   */
  count: number;
  /** Nothing but spare parts beneath it: its page lists those. */
  spareOnly: boolean;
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
      by: ["categoryId", "isSparePart"],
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

  const direct = new Map<string, { goods: number; spare: number }>();
  for (const c of counts) {
    const entry = direct.get(c.categoryId!) ?? { goods: 0, spare: 0 };
    if (c.isSparePart) entry.spare += c._count._all;
    else entry.goods += c._count._all;
    direct.set(c.categoryId!, entry);
  }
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
        goods: direct.get(c.id)?.goods ?? 0,
        spare: direct.get(c.id)?.spare ?? 0,
        count: 0,
        spareOnly: false,
      },
    ])
  );

  const roots: CategoryNode[] = [];
  for (const c of categories) {
    const node = nodes.get(c.id)!;
    if (c.parentId && nodes.has(c.parentId)) nodes.get(c.parentId)!.children.push(node);
    else roots.push(node);
  }

  roots.forEach(rollUp);
  return roots;
}

/**
 * Roll counts up the tree, so a parent shows what is reachable beneath it, and
 * settle what each category's page lists. Mutates the nodes; pure otherwise.
 */
export function rollUp(n: CategoryNode): void {
  n.children.forEach(rollUp);
  n.goods += n.children.reduce((a, c) => a + c.goods, 0);
  n.spare += n.children.reduce((a, c) => a + c.spare, 0);
  n.spareOnly = n.goods === 0 && n.spare > 0;
  n.count = n.spareOnly ? n.spare : n.goods;
}

/** A node anywhere in the tree, by id. */
export function findCategoryNode(tree: CategoryNode[], id: string): CategoryNode | null {
  for (const node of tree) {
    if (node.id === id) return node;
    const found = findCategoryNode(node.children, id);
    if (found) return found;
  }
  return null;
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
