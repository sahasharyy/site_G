/**
 * Server component. The locale comes from the path prefix, never from state.
 */

import Link from "next/link";
import { ConsentSettings } from "@/components/marketing";
import { dictionary, localePath, type Locale } from "@/lib/locale";

const label = {
  font: "600 11px/1 var(--font-heading)",
  letterSpacing: ".1em",
  textTransform: "uppercase" as const,
  color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
};

export function Footer({ locale }: { locale: Locale }) {
  const t = dictionary(locale);
  return (
    <footer style={{ borderTop: "1px solid var(--color-divider)", marginTop: 40, background: "var(--color-bg)" }}>
      <div
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          padding: "34px 24px",
          display: "flex",
          justifyContent: "space-between",
          gap: 40,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: "34ch" }}>
          <span style={{ font: "600 22px/1 var(--font-heading)", letterSpacing: ".14em" }}>GEBERIT</span>
          <Link
            href={localePath(locale, "catalog")}
            style={{ fontSize: 13, textDecoration: "none", color: "var(--color-text)" }}
          >
            {t.catalogue}
          </Link>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <span style={label}>{t.admin}</span>
          <Link href="/admin" style={{ fontSize: 13, textDecoration: "none", color: "var(--color-text)" }}>
            /admin
          </Link>
        </div>
      </div>
      <div
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          padding: "0 24px 26px",
          fontSize: 12,
          color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
        }}
      >
        {t.indicativePrice}{" "}
        <ConsentSettings locale={locale} />
      </div>
    </footer>
  );
}
