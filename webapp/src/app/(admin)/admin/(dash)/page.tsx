import Link from "next/link";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { withinRetention } from "@/lib/admin/personal-data";

export const dynamic = "force-dynamic";

/**
 * The overview.
 *
 * Six numbers, chosen because each one is a question somebody actually asks
 * and each links to the screen that answers it. The old dashboard counted
 * orders and revenue, neither of which exists: the site takes requests and
 * issues no invoices.
 */
export default async function AdminDashboard() {
  const [total, published, missing, overrides, newRequests, lastImport] = await Promise.all([
    prisma.product.count(),
    prisma.product.count({ where: { isPublished: true } }),
    prisma.product.count({ where: { missingInFeed: true } }),
    prisma.priceOverride.count(),
    // Retention applies here too. Without it the dashboard says "5 new" and the
    // list it links to shows 4, with no way to reach the fifth — the number and
    // the page it points at have to agree.
    prisma.orderRequest.count({ where: { ...withinRetention(), status: "NEW" } }),
    prisma.importLog.findFirst({ orderBy: { startedAt: "desc" } }),
  ]);

  let rate: string;
  try {
    rate = (await getEurRate(prisma)).toString();
  } catch {
    rate = "не встановлено";
  }

  const cells: { label: string; value: string; href: string }[] = [
    { label: "Нових заявок", value: String(newRequests), href: "/admin/requests?status=NEW" },
    { label: "Позицій у каталозі", value: String(total), href: "/admin/catalog" },
    { label: "Опубліковано", value: String(published), href: "/admin/catalog?filter=published" },
    { label: "Немає у вивантаженні", value: String(missing), href: "/admin/catalog?filter=missing" },
    { label: "Перевизначень ціни", value: String(overrides), href: "/admin/prices" },
    { label: "Курс EUR", value: rate, href: "/admin/settings" },
    {
      label: "Останній імпорт",
      value: lastImport ? `${lastImport.fileName} — ${lastImport.status}` : "ще не було",
      href: "/admin/imports",
    },
  ];

  return (
    <div style={{ padding: 24 }}>
      <h1 style={{ font: "600 26px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 20 }}>
        Огляд
      </h1>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 12 }}>
        {cells.map((c) => (
          <Link
            key={c.label}
            href={c.href}
            className="blueprint"
            style={{ padding: "16px 18px", textDecoration: "none", color: "inherit", display: "block" }}
          >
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
          </Link>
        ))}
      </div>
    </div>
  );
}
