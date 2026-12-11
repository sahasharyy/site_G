import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Geberit — адміністрування",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

/**
 * Root layout for the admin area.
 *
 * Separate from the storefront's because the storefront's root is
 * `[locale]/layout.tsx` — it needs the locale to set `<html lang>`, and the
 * admin panel has no locale prefix. Next allows a root layout per route group;
 * this is that.
 */
export default function AdminRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
