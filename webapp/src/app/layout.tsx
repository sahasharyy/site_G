import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/app-shell";
import { getAllProducts, getAllCategories } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Geberit — Online Store",
  description: "Geberit sanitary systems — official online store prototype.",
};

// The storefront reads live catalog/stock data (editable from the admin panel),
// so pages must render per-request rather than be baked at build time.
export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [products, categories] = await Promise.all([getAllProducts(), getAllCategories()]);

  return (
    <html lang="uk">
      <body>
        <Providers products={products} categories={categories}>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
