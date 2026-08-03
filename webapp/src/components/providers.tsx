"use client";

import type { ReactNode } from "react";
import { LangProvider } from "@/context/lang-context";
import { CartProvider } from "@/context/cart-context";
import { WishlistProvider } from "@/context/wishlist-context";
import { CompareProvider } from "@/context/compare-context";
import { RecentProvider } from "@/context/recent-context";
import { MyOrdersProvider } from "@/context/my-orders-context";
import { ToastProvider } from "@/context/toast-context";
import { PromoProvider } from "@/context/promo-context";
import { CatalogProvider } from "@/context/catalog-context";
import type { ProductDTO, CategoryDTO } from "@/lib/types";

export function Providers({
  products,
  categories,
  children,
}: {
  products: ProductDTO[];
  categories: CategoryDTO[];
  children: ReactNode;
}) {
  return (
    <CatalogProvider products={products} categories={categories}>
      <LangProvider>
        <ToastProvider>
          <CartProvider>
            <WishlistProvider>
              <CompareProvider>
                <RecentProvider>
                  <MyOrdersProvider>
                    <PromoProvider>{children}</PromoProvider>
                  </MyOrdersProvider>
                </RecentProvider>
              </CompareProvider>
            </WishlistProvider>
          </CartProvider>
        </ToastProvider>
      </LangProvider>
    </CatalogProvider>
  );
}
