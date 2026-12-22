import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import "../globals.css";
import { Marketing } from "@/components/marketing";
import { Footer } from "@/components/footer";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { dictionary, isLocale, localeAlternates, localePath, LOCALES, type Locale } from "@/lib/locale";
import { readCart, totalQuantity } from "@/lib/cart/cookie";
import { siteUrl, SITE_NAME } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Root layout for the storefront, one per locale.
 *
 * It is a root layout — it carries `<html>` and `<body>` — because `lang` has
 * to be the locale of the page, and only a layout under `[locale]` knows that.
 * An English page served as `<html lang="uk">` is wrong for a screen reader and
 * for a crawler alike.
 */

export async function generateMetadata(props: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await props.params;
  if (!isLocale(locale)) return {};
  return {
    metadataBase: new URL(siteUrl()),
    title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
    alternates: { languages: localeAlternates("", siteUrl()) },
    // Search Console ownership, by meta tag (E3). Off unless set. A DNS record
    // on the domain is the better method — it covers every prefix and
    // protocol — and needs nothing from the code at all.
    // Meta asks the same before a domain's events count in its ads.
    ...(process.env.GOOGLE_SITE_VERIFICATION || process.env.META_DOMAIN_VERIFICATION
      ? {
          verification: {
            ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
            ...(process.env.META_DOMAIN_VERIFICATION
              ? { other: { "facebook-domain-verification": process.env.META_DOMAIN_VERIFICATION } }
              : {}),
          },
        }
      : {}),
  };
}

/** The three locales are known at build time; nothing else is a page. */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export default async function LocaleLayout(props: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await props.params;
  // An unknown prefix is not a language and not a page. Guessing one from
  // Accept-Language is exactly the redirect CLAUDE.md forbids.
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);

  // The count is read on the server and rendered into the HTML. A client-side
  // badge would be one more reason for the storefront to ship JavaScript, and
  // would show a stale number until it hydrated.
  const cartCount = totalQuantity(await readCart());

  return (
    <html lang={l}>
      <body>
        <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
          {/* First stop for the keyboard: past the header to the page (QA, second round). */}
          <a href="#content" className="skip-link">
            {t.skipToContent}
          </a>
          <header
            style={{
              borderBottom: "1px solid var(--color-divider)",
              padding: "10px 24px",
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
              gap: 18,
            }}
          >
            <Link
              href={localePath(l, "cart")}
              style={{ fontSize: 13, color: "var(--color-accent)" }}
            >
              {t.cart}
              {cartCount > 0 ? ` (${cartCount})` : ""}
            </Link>
            <LocaleSwitcher current={l} />
          </header>
          <div id="content" style={{ flex: 1 }}>{props.children}</div>
          <Footer locale={l} />
        </div>
        <Marketing locale={l} />
      </body>
    </html>
  );
}
