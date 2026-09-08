import Link from "next/link";
import { prisma } from "@/lib/db";
import { notFound } from "next/navigation";
import { categoryTree } from "@/lib/catalog-tree";
import { dictionary, isLocale, localeAlternates, localePath, type Locale } from "@/lib/locale";
import { siteUrl } from "@/lib/site";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

/**
 * The entry point to the catalogue.
 *
 * Server-rendered, like everything under it: the category tiles are real links
 * a crawler can follow to reach every listing, which is half of what this site
 * exists to fix.
 */
export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await props.params;
  if (!isLocale(locale)) return {};
  return {
    alternates: { canonical: `${siteUrl()}${localePath(locale)}`, languages: localeAlternates("", siteUrl()) },
  };
}

export default async function Home(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);
  const [tree, published] = await Promise.all([
    categoryTree(l),
    prisma.product.count({ where: { isPublished: true } }),
  ]);

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "56px 24px" }}>
      <span
        style={{
          font: "600 11px/1 var(--font-heading)",
          letterSpacing: ".1em",
          textTransform: "uppercase",
          color: "var(--color-accent)",
        }}
      >
        Geberit
      </span>
      <h1 style={{ font: "600 34px/1.1 var(--font-heading)", letterSpacing: ".02em", margin: "12px 0 10px" }}>
        Geberit
      </h1>
      <p style={{ maxWidth: "60ch", color: "color-mix(in srgb,var(--color-text) 70%,transparent)", marginBottom: 30 }}>
        {published} {t.positions}. <code>115.770.SI.5</code> · <code>115770SI5</code> ·{" "}
        <code>115 770 si 5</code>
      </p>

      <form action={localePath(l, "catalog")} method="get" style={{ display: "flex", gap: 0, maxWidth: 460, marginBottom: 40 }}>
        <input
          className="input"
          type="search"
          name="q"
          placeholder={t.searchPlaceholder}
          aria-label={t.search}
          style={{ flex: 1, borderRight: 0 }}
        />
        <button type="submit" className="btn btn-secondary">
          {t.search}
        </button>
      </form>

      {tree.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 12 }}>
          {tree.map((node) => (
            <Link
              key={node.id}
              href={localePath(l, `category/${node.slug}`)}
              className="blueprint"
              style={{ padding: "18px 20px", textDecoration: "none", color: "var(--color-text)" }}
            >
              <i className="corner" />
              <i className="corner" />
              <i className="corner" />
              <i className="corner" />
              <div style={{ font: "600 17px/1.2 var(--font-heading)" }}>{node.nameUk}</div>
              <div
                style={{
                  fontSize: 12,
                  marginTop: 6,
                  color: "color-mix(in srgb,var(--color-text) 55%,transparent)",
                }}
              >
                {node.count} {t.positions}
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
