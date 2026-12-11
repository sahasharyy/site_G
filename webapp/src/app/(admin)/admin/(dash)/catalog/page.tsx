import Link from "next/link";
import { prisma } from "@/lib/db";
import { normalizeArticle } from "@/lib/import";
import {
  PageTitle,
  Panel,
  Notice,
  Empty,
  tableStyle,
  thStyle,
  tdStyle,
  monoStyle,
  inputStyle,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const PER_PAGE = 50;

/**
 * The catalogue, as the person maintaining it sees it.
 *
 * Searching by article uses the normalised column, so `115.770.SI.5`,
 * `115770SI5` and `115 770 si 5` all find the position — the same rule the
 * storefront search follows, because an editor types an article the same way a
 * customer does.
 *
 * The filters are the questions actually asked of this screen: what is not
 * published, and what has gone missing from the feed.
 */
export default async function AdminCatalogPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const filter = typeof params.filter === "string" ? params.filter : "";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);

  const where: Record<string, unknown> = {};
  if (q) {
    const normalized = normalizeArticle(q);
    where.OR = [
      { articleNormalized: { contains: normalized } },
      { nameUk: { contains: q, mode: "insensitive" } },
    ];
  }
  if (filter === "unpublished") where.isPublished = false;
  if (filter === "published") where.isPublished = true;
  if (filter === "missing") where.missingInFeed = true;

  const [products, total, stats] = await Promise.all([
    prisma.product.findMany({
      where,
      orderBy: { article: "asc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: {
        article: true,
        nameUk: true,
        priceEur: true,
        isPublished: true,
        missingInFeed: true,
        missingFeedCount: true,
        lifecycle: true,
        stock: { select: { warehouse: true, qty: true } },
      },
    }),
    prisma.product.count({ where }),
    Promise.all([
      prisma.product.count(),
      prisma.product.count({ where: { isPublished: false } }),
      prisma.product.count({ where: { missingInFeed: true } }),
    ]),
  ]);

  const [allCount, unpublishedCount, missingCount] = stats;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const link = (f: string) => `/admin/catalog${f ? `?filter=${f}` : ""}${q ? `${f ? "&" : "?"}q=${encodeURIComponent(q)}` : ""}`;

  return (
    <div>
      <PageTitle hint="Ціни, назви, наявність і категорії приходять з вивантаження. Тут редагується те, чого імпорт не торкається: публікація, описи, SEO — та ручна поправка наявності між вивантаженнями.">
        Каталог
      </PageTitle>

      {params.error === "unknown_article" && <Notice kind="error">Такого артикула немає.</Notice>}

      <Panel style={{ marginBottom: 16 }}>
        <form method="get" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {filter && <input type="hidden" name="filter" value={filter} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Артикул у будь-якому написанні або назва…"
            aria-label="Пошук у каталозі"
            style={{ ...inputStyle, flex: "1 1 320px", width: "auto" }}
          />
          <button type="submit" className="btn" style={{ padding: "8px 18px" }}>
            Знайти
          </button>
        </form>
      </Panel>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <Link href={link("")} className={filter === "" ? "btn" : "btn-ghost"} style={{ padding: "5px 12px", fontSize: 13 }}>
          Усі ({allCount})
        </Link>
        <Link href={link("unpublished")} className={filter === "unpublished" ? "btn" : "btn-ghost"} style={{ padding: "5px 12px", fontSize: 13 }}>
          Не опубліковані ({unpublishedCount})
        </Link>
        <Link href={link("missing")} className={filter === "missing" ? "btn" : "btn-ghost"} style={{ padding: "5px 12px", fontSize: 13 }}>
          Немає у вивантаженні ({missingCount})
        </Link>
      </div>

      {products.length === 0 ? (
        <Empty>
          {q
            ? `За запитом «${q}» нічого не знайдено. Артикул можна вводити з крапками або без — пошук нормалізує написання.`
            : "Каталог порожній. Позиції з’являються після імпорту файла products."}
        </Empty>
      ) : (
        <Panel>
          <div style={{ overflowX: "auto" }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Артикул</th>
                  <th style={thStyle}>Назва</th>
                  <th style={thStyle}>Ціна</th>
                  <th style={thStyle}>Наявність</th>
                  <th style={thStyle}>Публікація</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const kyiv = p.stock.find((s) => s.warehouse === "KYIV")?.qty ?? 0;
                  const transit = p.stock.find((s) => s.warehouse === "TRANSIT")?.qty ?? 0;
                  return (
                    <tr key={p.article}>
                      <td style={{ ...tdStyle, ...monoStyle }}>
                        <Link
                          href={`/admin/catalog/${encodeURIComponent(p.article)}`}
                          style={{ color: "var(--color-accent)" }}
                        >
                          {p.article}
                        </Link>
                      </td>
                      <td style={tdStyle}>
                        {p.nameUk}
                        {p.lifecycle !== "ACTIVE" && (
                          <div style={{ fontSize: 12, color: "#8a6100" }}>{p.lifecycle.toLowerCase()}</div>
                        )}
                        {p.missingInFeed && (
                          <div style={{ fontSize: 12, color: "#b3261e" }}>
                            немає у вивантаженні ({p.missingFeedCount})
                          </div>
                        )}
                      </td>
                      <td style={{ ...tdStyle, ...monoStyle }}>{p.priceEur.toString()} €</td>
                      <td style={{ ...tdStyle, ...monoStyle }}>
                        {kyiv}
                        {transit > 0 && (
                          <span style={{ opacity: 0.65 }}> +{transit} в дорозі</span>
                        )}
                      </td>
                      <td style={tdStyle}>
                        {p.isPublished ? (
                          <span style={{ color: "#1c7c3f", fontWeight: 600 }}>опубліковано</span>
                        ) : (
                          <span style={{ opacity: 0.6 }}>ні</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {pages > 1 && (
        <div style={{ display: "flex", gap: 6, marginTop: 16, flexWrap: "wrap" }}>
          {Array.from({ length: Math.min(pages, 40) }, (_, i) => i + 1).map((n) => (
            <Link
              key={n}
              href={`/admin/catalog?${filter ? `filter=${filter}&` : ""}${q ? `q=${encodeURIComponent(q)}&` : ""}page=${n}`}
              className={n === page ? "btn" : "btn-ghost"}
              style={{ padding: "4px 10px", fontSize: 13 }}
            >
              {n}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
