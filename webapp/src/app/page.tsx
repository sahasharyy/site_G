import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Placeholder root route.
 *
 * The storefront — catalogue, facets, product pages, search — is rebuilt as
 * server-rendered pages in block C, on the search index and the database. The
 * previous version shipped the whole catalogue to the browser and filtered it
 * there, which is exactly why the old site is not indexed, so it was removed
 * rather than patched. Its markup remains in git history for the rebuild.
 */
export default async function Home() {
  const [published, total] = await Promise.all([
    prisma.product.count({ where: { isPublished: true } }),
    prisma.product.count(),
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
      <h1 style={{ font: "600 34px/1.1 var(--font-heading)", letterSpacing: ".02em", margin: "12px 0 16px" }}>
        Каталог готується
      </h1>
      <p style={{ maxWidth: "60ch", color: "color-mix(in srgb,var(--color-text) 70%,transparent)" }}>
        Дані завантажено через імпорт-шлюз: {total} позицій, з них {published} опубліковано. Вітрину
        з серверним рендерингом, фасетами та пошуком за артикулом буде зібрано в блоці C.
      </p>
    </main>
  );
}
