/**
 * Language switcher — a server component, three links.
 *
 * It reads the current path from the header the proxy sets, so switching
 * language from a product page lands on that product page rather than the home
 * page, and does so with no JavaScript at all. CLAUDE.md permits a client
 * component here; it is not needed, and not shipping one keeps the storefront's
 * "no JavaScript of its own" property intact.
 */

import Link from "next/link";
import { headers } from "next/headers";
import { LOCALES, LOCALE_NAMES, localePath, type Locale } from "@/lib/locale";

/** Strip the locale prefix, leaving the path the other locales share. */
export function pathWithoutLocale(pathname: string): string {
  const match = pathname.match(/^\/(uk|en|ru)(\/.*)?$/);
  return match ? (match[2] ?? "") : pathname;
}

export async function LocaleSwitcher({ current }: { current: Locale }) {
  const headerList = await headers();
  const pathname = headerList.get("x-pathname") ?? localePath(current);
  const search = headerList.get("x-search") ?? "";
  const rest = pathWithoutLocale(pathname);

  return (
    <nav style={{ display: "flex", gap: 4 }} aria-label="Мова / Language">
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={`${localePath(l, rest)}${search}`}
          hrefLang={l}
          aria-current={l === current ? "true" : undefined}
          title={LOCALE_NAMES[l]}
          style={{
            fontSize: 12,
            padding: "3px 8px",
            textDecoration: "none",
            textTransform: "uppercase",
            letterSpacing: ".06em",
            border: "1px solid var(--color-divider)",
            background: l === current ? "var(--color-accent)" : "transparent",
            color: l === current ? "var(--color-bg)" : "var(--color-text)",
          }}
        >
          {l}
        </Link>
      ))}
    </nav>
  );
}
