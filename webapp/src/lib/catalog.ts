import { prisma } from "./db";
import { toProductDTO, toCategoryDTO } from "./serialize";
import { productInclude } from "./queries";
import type { ProductDTO, CategoryDTO } from "./types";

export async function getAllProducts(): Promise<ProductDTO[]> {
  const rows = await prisma.product.findMany({
    include: productInclude,
    orderBy: { popularity: "desc" },
  });
  return rows.map(toProductDTO);
}

export async function getProduct(id: string): Promise<ProductDTO | null> {
  const row = await prisma.product.findUnique({
    where: { id },
    include: productInclude,
  });
  return row ? toProductDTO(row) : null;
}

export async function getAllCategories(): Promise<CategoryDTO[]> {
  const rows = await prisma.category.findMany({ orderBy: { order: "asc" } });
  return rows.map(toCategoryDTO);
}
