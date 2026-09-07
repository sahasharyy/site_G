import type { Metadata } from "next";
import "./globals.css";
import { Footer } from "@/components/footer";
import { siteUrl, SITE_NAME, SITE_TAGLINE_EN } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_TAGLINE_EN,
  applicationName: SITE_NAME,
};

// The storefront reads live catalogue data, so pages render per request rather
// than being baked at build time.
export const dynamic = "force-dynamic";

/**
 * Deliberately thin.
 *
 * The previous layout loaded the entire catalogue and handed it to a client
 * context, which is the practice CLAUDE.md forbids outright — 4 000 positions
 * filtered and faceted in the browser is the reason the old site is not
 * indexed. Nothing is fetched here. The catalogue, header and language
 * switching are rebuilt as server components in block C.
 */
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="uk">
      <body>
        <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
          <div style={{ flex: 1 }}>{children}</div>
          <Footer />
        </div>
      </body>
    </html>
  );
}
