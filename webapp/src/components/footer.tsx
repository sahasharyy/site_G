/**
 * Server component. No language context: the locale will come from the path
 * prefix (/uk/, /en/, /ru/) in C3, not from React state, and the Ukrainian
 * version is the default and canonical one.
 */

import Link from "next/link";

const label = {
  font: "600 11px/1 var(--font-heading)",
  letterSpacing: ".1em",
  textTransform: "uppercase" as const,
  color: "color-mix(in srgb,var(--color-text) 50%,transparent)",
};

export function Footer() {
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
          <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
            Сантехнічні системи Geberit
          </span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
          <span style={label}>Адміністрування</span>
          <Link href="/admin" style={{ fontSize: 13, textDecoration: "none", color: "var(--color-text)" }}>
            Панель керування
          </Link>
        </div>
      </div>
      <div
        style={{
          maxWidth: 1240,
          margin: "0 auto",
          padding: "0 24px 26px",
          fontSize: 12,
          color: "color-mix(in srgb,var(--color-text) 50%,transparent)",
        }}
      >
        Ціни на сайті є орієнтовними і фіксуються в момент виставлення рахунку.
      </div>
    </footer>
  );
}
