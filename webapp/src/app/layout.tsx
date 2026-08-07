import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/app-shell";
import { getAllProducts, getAllCategories } from "@/lib/catalog";
import { siteUrl, SITE_NAME, SITE_TAGLINE_EN } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: {
    default: `${SITE_NAME} — ${SITE_TAGLINE_EN}`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_TAGLINE_EN,
  applicationName: SITE_NAME,
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} — ${SITE_TAGLINE_EN}`,
    description: SITE_TAGLINE_EN,
  },
  twitter: { card: "summary_large_image" },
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
