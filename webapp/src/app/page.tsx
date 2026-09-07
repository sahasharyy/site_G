import Link from "next/link";
import { prisma } from "@/lib/db";
import { categoryTree } from "@/lib/catalog-tree";

export const dynamic = "force-dynamic";

/**
 * The entry point to the catalogue.
 *
 * Server-rendered, like everything under it: the category tiles are real links
 * a crawler can follow to reach every listing, which is half of what this site
 * exists to fix.
 */
export default async function Home() {
  const [tree, published] = await Promise.all([
    categoryTree(),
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
        Сантехнічні системи
      </h1>
      <p style={{ maxWidth: "60ch", color: "color-mix(in srgb,var(--color-text) 70%,transparent)", marginBottom: 30 }}>
        {published} позицій у каталозі. Пошук працює за артикулом у будь-якому написанні —{" "}
        <code>115.770.SI.5</code>, <code>115770SI5</code>, <code>115 770 si 5</code>.
      </p>

      <form action="/catalog" method="get" style={{ display: "flex", gap: 0, maxWidth: 460, marginBottom: 40 }}>
        <input
          className="input"
          type="search"
          name="q"
          placeholder="Артикул або назва…"
          aria-label="Пошук"
          style={{ flex: 1, borderRight: 0 }}
        />
        <button type="submit" className="btn btn-secondary">
          Знайти
        </button>
      </form>

      {tree.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 12 }}>
          {tree.map((node) => (
            <Link
              key={node.id}
              href={`/category/${node.slug}`}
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
                {node.count} позицій
              </div>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
