"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { ProductDTO, CategoryDTO } from "@/lib/types";

interface CatalogContextValue {
  products: ProductDTO[];
  categories: CategoryDTO[];
  productById: Map<string, ProductDTO>;
  categoryById: Map<string, CategoryDTO>;
}

const CatalogContext = createContext<CatalogContextValue | null>(null);

export function CatalogProvider({
  products,
  categories,
  children,
}: {
  products: ProductDTO[];
  categories: CategoryDTO[];
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({
      products,
      categories,
      productById: new Map(products.map((p) => [p.id, p])),
      categoryById: new Map(categories.map((c) => [c.id, c])),
    }),
    [products, categories]
  );

  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) throw new Error("useCatalog must be used within CatalogProvider");
  return ctx;
}
