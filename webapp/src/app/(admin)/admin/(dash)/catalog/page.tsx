import Link from "next/link";
import { prisma } from "@/lib/db";
import { isOwner } from "@/lib/admin-guard";
import { publishHiddenAction } from "@/lib/admin/actions";
import { catalogSearchWhere, planBulkPublish } from "@/lib/admin/bulk-publish";
import {
  PageTitle,
  Panel,
  Notice,
  Label,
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

  const where = catalogSearchWhere(q);
  if (filter === "unpublished") where.isPublished = false;
  if (filter === "published") where.isPublished = true;
  if (filter === "missing") where.missingInFeed = true;

  const [products, total, stats, owner, plan] = await Promise.all([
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
    isOwner(),
    planBulkPublish(prisma, q),
  ]);

  const [allCount, unpublishedCount, missingCount] = stats;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const link = (f: string) => `/admin/catalog${f ? `?filter=${f}` : ""}${q ? `${f ? "&" : "?"}q=${encodeURIComponent(q)}` : ""}`;

  // Publishing in bulk is the owner's, and is confirmed with the number in view
  // (see publishHiddenAction).
  const bulk = owner && (params.bulk === "confirm" || params.bulk === "changed") ? params.bulk : null;
  const justPublished = typeof params.published === "string" ? Number.parseInt(params.published, 10) : 0;
  const n = (value: number) => value.toLocaleString("uk-UA");
  const skipped = (
    <>
      {plan.missing > 0 && (
        <p style={{ fontSize: 14, lineHeight: 1.6, margin: "0 0 10px" }}>
          Залишаться прихованими, бо їх немає в останньому вивантаженні: {n(plan.missing)}.
        </p>
      )}
      {plan.uncategorised > 0 && (
        <p style={{ fontSize: 14, lineHeight: 1.6, margin: "0 0 10px" }}>
          Залишаться прихованими, бо не мають категорії: {n(plan.uncategorised)}. Імпортуйте файл
          categories і повторіть.
        </p>
      )}
    </>
  );
  const back = `/admin/catalog${q ? `?q=${encodeURIComponent(q)}` : ""}`;

  return (
    <div>
      <PageTitle hint="Ціни, назви, наявність і категорії приходять з вивантаження. Тут редагується те, чого імпорт не торкається: публікація, описи, SEO — та ручна поправка наявності між вивантаженнями.">
        Каталог
      </PageTitle>

      {params.error === "unknown_article" && <Notice kind="error">Такого артикула немає.</Notice>}
      {justPublished > 0 && (
        <Notice kind="ok">Опубліковано позицій: {n(justPublished)}.</Notice>
      )}
      {params.index === "stale" && (
        <Notice kind="warn">
          Пошуковий індекс не відповів, тому на вітрині нових позицій ще не видно. Коли пошук
          запрацює, виконайте на сервері:{" "}
          <code style={monoStyle}>docker compose run --rm migrate npm run reindex</code>
        </Notice>
      )}
      {bulk === "changed" && (
        <Notice kind="warn">
          Поки ви підтверджували, кількість прихованих позицій змінилася. Нічого не опубліковано —
          перевірте нове число.
        </Notice>
      )}

      {bulk && plan.ready === 0 && (
        <Panel style={{ maxWidth: 620, marginBottom: 16 }}>
          <Label>Публікувати нічого</Label>
          <p style={{ fontSize: 15, lineHeight: 1.6, margin: "0 0 10px" }}>
            Немає прихованих позицій, які можна опублікувати{q ? ` за запитом «${q}»` : ""}.
          </p>
          {skipped}
        </Panel>
      )}
      {bulk && plan.ready > 0 && (
        <Panel style={{ maxWidth: 620, marginBottom: 16, borderColor: "var(--color-danger, #b3261e)" }}>
          <Label>Підтвердіть публікацію</Label>
          <p style={{ fontSize: 15, lineHeight: 1.6, margin: "0 0 10px" }}>
            На вітрині з’явиться позицій: <strong>{n(plan.ready)}</strong>
            {q ? ` — усі приховані за запитом «${q}»` : " — усі приховані в каталозі"}. Серед них
            можуть бути й ті, що ви сховали вручну: сайт не відрізняє їх від щойно імпортованих.
            Сховати назад можна лише по одній.
          </p>
          {skipped}
          <form action={publishHiddenAction} style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14 }}>
            <input type="hidden" name="q" value={q} />
            <input type="hidden" name="count" value={plan.ready} />
            <button type="submit" className="btn" style={{ padding: "9px 18px" }}>
              Так, опублікувати {n(plan.ready)}
            </button>
            <Link href={back} style={{ fontSize: 14 }}>
              Скасувати
            </Link>
          </form>
        </Panel>
      )}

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
        {owner && !bulk && plan.ready + plan.uncategorised > 0 && (
          <Link
            href={`/admin/catalog?bulk=confirm${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className="btn"
            style={{ padding: "5px 12px", fontSize: 13, marginLeft: "auto" }}
          >
            {q ? "Опублікувати знайдені приховані" : "Опублікувати всі приховані"} ({plan.ready})
          </Link>
        )}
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
