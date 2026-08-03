import { prisma } from "./db";
import { toProductDTO, toCategoryDTO } from "./serialize";
import type { ProductDTO, CategoryDTO } from "./types";

export async function getAllProducts(): Promise<ProductDTO[]> {
  const rows = await prisma.product.findMany({
    include: { specs: true, finishes: true, reviews: true },
    orderBy: { popularity: "desc" },
  });
  return rows.map(toProductDTO);
}

export async function getProduct(id: string): Promise<ProductDTO | null> {
  const row = await prisma.product.findUnique({
    where: { id },
    include: { specs: true, finishes: true, reviews: true },
  });
  return row ? toProductDTO(row) : null;
}

export async function getAllCategories(): Promise<CategoryDTO[]> {
  const rows = await prisma.category.findMany({ orderBy: { order: "asc" } });
  return rows.map(toCategoryDTO);
}
