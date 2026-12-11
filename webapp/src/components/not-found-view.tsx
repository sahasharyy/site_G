import Link from "next/link";
import { SearchBox } from "@/components/search-box";
import { dictionary, isLocale, localePath, DEFAULT_LOCALE, type Locale } from "@/lib/locale";

/** The locale of a path, for pages that are not handed one (not-found pages). */
export function localeOfPath(path: string | null | undefined): Locale {
  const first = (path ?? "").split("/")[1] ?? "";
  return isLocale(first) ? first : DEFAULT_LOCALE;
}

/**
 * What a 404 says, in the reader's language, with a way forward: the search,
 * the catalogue, the home page. Next's default was an English sentence and
 * nothing to click, on a Ukrainian site (QA M6).
 */
export function NotFoundView({ locale }: { locale: Locale }) {
  const t = dictionary(locale);
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "72px 24px" }}>
      <p style={{ font: "600 13px/1 var(--font-heading)", letterSpacing: ".12em", color: "var(--color-accent)", marginBottom: 14 }}>
        404
      </p>
      <h1 style={{ font: "600 32px/1.15 var(--font-heading)", letterSpacing: ".02em", margin: "0 0 14px" }}>{t.notFoundTitle}</h1>
      <p style={{ fontSize: 16, lineHeight: 1.6, maxWidth: "60ch", margin: "0 0 26px" }}>{t.notFoundBody}</p>
      <SearchBox locale={locale} />
      <p style={{ display: "flex", gap: 22, marginTop: 26, fontSize: 15 }}>
        <Link href={localePath(locale, "catalog")}>{t.catalogue}</Link>
        <Link href={localePath(locale, "")}>{t.home}</Link>
      </p>
    </main>
  );
}
