import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";

export const dynamic = "force-dynamic";

/**
 * Minimal dashboard against the new data model.
 *
 * The previous one counted orders, revenue and low stock — none of which the
 * MVP has any more: the site takes requests, not orders, and stock lives per
 * warehouse. D2 builds the real screens (EUR rate, requests, import with
 * journal and rollback, active price overrides).
 */
export default async function AdminDashboard() {
  const [total, published, missing, overrides, lastImport] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { isPublished: true } }),
    prisma.product.count({ where: { missingInFeed: true } }),
    prisma.priceOverride.count(),
    prisma.importLog.findFirst({ orderBy: { startedAt: "desc" } }),
  ]);

  let rate: string;
  try {
    rate = (await getEurRate(prisma)).toString();
  } catch {
    rate = "не встановлено";
  }

  const cells: { label: string; value: string }[] = [
    { label: "Позицій у каталозі", value: String(total) },
    { label: "Опубліковано", value: String(published) },
    { label: "Відсутні у вивантаженні", value: String(missing) },
    { label: "Активних перевизначень ціни", value: String(overrides) },
    { label: "Курс EUR", value: rate },
    {
      label: "Останній імпорт",
      value: lastImport ? `${lastImport.fileName} — ${lastImport.status}` : "ще не було",
    },
  ];

  return (
    <div style={{ padding: 24 }}>
      <h1 style={{ font: "600 26px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 20 }}>
        Огляд
      </h1>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12 }}>
        {cells.map((c) => (
          <div key={c.label} className="blueprint" style={{ padding: "16px 18px" }}>
            <i className="corner" />
            <i className="corner" />
            <i className="corner" />
            <i className="corner" />
            <div
              style={{
                font: "600 11px/1 var(--font-heading)",
                letterSpacing: ".1em",
                textTransform: "uppercase",
                color: "color-mix(in srgb,var(--color-text) 50%,transparent)",
                marginBottom: 10,
              }}
            >
              {c.label}
            </div>
            <div style={{ font: "600 24px/1 var(--font-heading)" }}>{c.value}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
