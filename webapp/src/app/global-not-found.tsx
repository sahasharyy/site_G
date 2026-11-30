import "./globals.css";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { NotFoundView, localeOfPath } from "@/components/not-found-view";
import { dictionary } from "@/lib/locale";
import { SITE_NAME } from "@/lib/site";

/**
 * Any URL no route matches — `/de`, `/uk/no/such/thing` — and anything a root
 * layout itself refuses. The site has two root layouts (storefront and admin)
 * and no app-wide one, which is exactly the case this file exists for: without
 * it Next falls back to its own English page with nothing to click.
 *
 * Enabled by `experimental.globalNotFound` in next.config.ts.
 */
// The title is set in the body (React hoists it): it depends on the language,
// and static metadata cannot.
export const metadata: Metadata = {
  robots: { index: false, follow: true },
};

export default async function GlobalNotFound() {
  const locale = localeOfPath((await headers()).get("x-pathname"));
  return (
    <html lang={locale}>
      <body>
        <title>{`${dictionary(locale).notFoundTitle} · ${SITE_NAME}`}</title>
        <NotFoundView locale={locale} />
      </body>
    </html>
  );
}
