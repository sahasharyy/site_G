import { prisma } from "@/lib/db";
import { toCategoryDTO } from "@/lib/serialize";
import { CategoriesManager, type AdminCategory } from "@/components/admin/categories-manager";

export const dynamic = "force-dynamic";

export default async function AdminCategoriesPage() {
  const rows = await prisma.category.findMany({
    orderBy: { order: "asc" },
    include: { _count: { select: { products: true } } },
  });
  const categories: AdminCategory[] = rows.map((c) => ({
    ...toCategoryDTO(c),
    productCount: c._count.products,
  }));
  return <CategoriesManager initialCategories={categories} />;
}
