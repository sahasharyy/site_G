import type { Metadata } from "next";
import { notFound } from "next/navigation";
import "../globals.css";
import { Footer } from "@/components/footer";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { isLocale, localeAlternates, LOCALES, type Locale } from "@/lib/locale";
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

  return (
    <html lang={l}>
      <body>
        <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
          <div
            style={{
              borderBottom: "1px solid var(--color-divider)",
              padding: "10px 24px",
              display: "flex",
              justifyContent: "flex-end",
            }}
          >
            <LocaleSwitcher current={l} />
          </div>
          <div style={{ flex: 1 }}>{props.children}</div>
          <Footer locale={l} />
        </div>
      </body>
    </html>
  );
}
