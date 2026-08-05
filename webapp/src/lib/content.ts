import { prisma } from "./db";
import { toBundleDTO, toStoreDTO } from "./serialize";
import { productInclude } from "./queries";
import type { BundleDTO, StoreDTO } from "./types";

export async function getAllBundles(): Promise<BundleDTO[]> {
  const rows = await prisma.bundle.findMany({
    orderBy: { order: "asc" },
    include: {
      items: {
        orderBy: { order: "asc" },
        include: { product: { include: productInclude } },
      },
    },
  });
  return rows.map(toBundleDTO);
}

export async function getAllStores(): Promise<StoreDTO[]> {
  const rows = await prisma.store.findMany({ orderBy: { id: "asc" } });
  return rows.map(toStoreDTO);
}
