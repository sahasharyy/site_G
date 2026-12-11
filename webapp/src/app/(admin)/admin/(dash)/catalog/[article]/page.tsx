import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { resolvePrice } from "@/lib/pricing";
import { setPublishedAction, setStockAction, saveContentAction } from "@/lib/admin/actions";
import {
  PageTitle,
  Panel,
  Notice,
  Label,
  inputStyle,
  monoStyle,
  tableStyle,
  thStyle,
  tdStyle,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const LOCALES = ["uk", "en", "ru"] as const;
type Loc = (typeof LOCALES)[number];

/**
 * One position.
 *
 * The screen is split along the line the data contract draws: what the feed
 * owns is shown and **not editable**, and what a person owns is editable. That
 * split is structural in the schema — the import has no column to write on
 * `Content` — so this page can state it plainly rather than relying on an
 * editor's restraint.
 *
 * The one exception is stock, which is editable because a shelf can be counted
 * between exports; the next import overwrites it, and the page says so.
 */
export default async function ProductEditPage(props: {
  params: Promise<{ article: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ article: raw }, params] = await Promise.all([props.params, props.searchParams]);
  const article = decodeURIComponent(raw);

  const product = await prisma.product.findUnique({
    where: { article },
    include: {
      stock: true,
      category: { select: { nameUk: true, path: true } },
      content: true,
      priceOverride: true,
      attributes: { orderBy: [{ key: "asc" }] },
      media: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!product) notFound();

  const locale = (typeof params.locale === "string" && (LOCALES as readonly string[]).includes(params.locale)
    ? params.locale
    : "uk") as Loc;

  const [rate, translations] = await Promise.all([
    getEurRate(prisma).catch(() => null),
    prisma.translation.findMany({
      where: { entityType: "PRODUCT", entityId: product.id, field: "name" },
      select: { locale: true, value: true },
    }),
  ]);

  const content = product.content.find((c) => c.locale === locale);
  const nameFor = translations.find((t) => t.locale === locale)?.value ?? "";

  const price =
    rate === null
      ? null
      : resolvePrice({
          priceEur: product.priceEur,
          override: product.priceOverride,
          globalRate: rate,
        });

  const kyiv = product.stock.find((s) => s.warehouse === "KYIV")?.qty ?? 0;
  const transit = product.stock.find((s) => s.warehouse === "TRANSIT")?.qty ?? 0;

  const readOnly = (label: string, value: string) => (
    <div style={{ marginBottom: 10 }}>
      <Label>{label}</Label>
      <div style={{ fontSize: 14 }}>{value}</div>
    </div>
  );

  return (
    <div>
      <Link href="/admin/catalog" style={{ fontSize: 13, color: "var(--color-accent)" }}>
        ← Каталог
      </Link>

      <div style={{ marginTop: 10 }}>
        <PageTitle>{product.nameUk}</PageTitle>
        <div style={{ ...monoStyle, fontSize: 15, marginTop: -14, marginBottom: 20 }}>
          {product.article}
        </div>
      </div>

      {params.saved === "published" && <Notice kind="ok">Прапорець публікації змінено.</Notice>}
      {params.saved === "stock" && (
        <Notice kind="ok">Наявність скоригована. Наступний імпорт перезапише це значення.</Notice>
      )}
      {params.saved === "content" && <Notice kind="ok">Тексти збережено.</Notice>}
      {params.index === "stale" && (
        <Notice kind="warn">
          Зміну збережено, але пошуковий індекс недоступний: каталог і пошук покажуть її після наступної
          переіндексації (npm run reindex).
        </Notice>
      )}

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        {/* ── What the feed owns ─────────────────────────────────────────── */}
        <Panel style={{ flex: "1 1 300px", minWidth: 280 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>
            З вивантаження
          </h2>
          <p
            style={{
              fontSize: 12,
              margin: "0 0 14px",
              color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
            }}
          >
            Редагується в обліковій системі, не тут. Кожен імпорт перезаписує ці поля.
          </p>
          {readOnly("Назва (uk)", product.nameUk)}
          {readOnly("Ціна в каталозі", `${product.priceEur.toString()} € (з ПДВ)`)}
          {price && readOnly("Показується на вітрині", `${price.uah} ₴ · ${price.eur} €`)}
          {product.priceOverride && (
            <Notice kind="warn">
              Діє перевизначення ціни: {product.priceOverride.priceEur.toString()} €
              {product.priceOverride.validUntil
                ? ` до ${product.priceOverride.validUntil.toISOString().slice(0, 10)}`
                : " безстроково"}
              . <Link href="/admin/prices">Перевизначення</Link>
            </Notice>
          )}
          {readOnly("Категорія", product.category?.nameUk ?? "— не призначена —")}
          {readOnly("Життєвий цикл", product.lifecycle.toLowerCase())}
          {product.replacedByArticle && readOnly("Замінено на", product.replacedByArticle)}
          {readOnly("Колекція", product.collection ?? "—")}
          {readOnly("Слаг", product.slug)}
          {product.missingInFeed && (
            <Notice kind="error">
              Артикула немає в останніх вивантаженнях ({product.missingFeedCount} поспіль). Позицію
              знято з публікації, але не видалено.
            </Notice>
          )}
        </Panel>

        {/* ── What a person owns ─────────────────────────────────────────── */}
        <div style={{ flex: "1 1 300px", minWidth: 280, display: "flex", flexDirection: "column", gap: 16 }}>
          <Panel>
            <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>Публікація</h2>
            <p style={{ fontSize: 13, margin: "0 0 12px", lineHeight: 1.55 }}>
              {product.isPublished
                ? "Позиція є на вітрині та в пошуковому індексі."
                : "Позиція прихована. Імпорт може зняти з публікації, але ніколи не публікує сам."}
            </p>
            <form action={setPublishedAction}>
              <input type="hidden" name="article" value={product.article} />
              <input type="hidden" name="published" value={product.isPublished ? "0" : "1"} />
              <button type="submit" className="btn" style={{ padding: "8px 16px" }}>
                {product.isPublished ? "Зняти з публікації" : "Опублікувати"}
              </button>
            </form>
          </Panel>

          <Panel>
            <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>Наявність</h2>
            <p
              style={{
                fontSize: 12,
                margin: "0 0 12px",
                color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
              }}
            >
              Ручна поправка між вивантаженнями. Наступний імпорт перезапише її — облікова система
              лишається джерелом істини.
            </p>
            {(["KYIV", "TRANSIT"] as const).map((w) => (
              <form
                key={w}
                action={setStockAction}
                style={{ display: "flex", gap: 8, alignItems: "flex-end", marginBottom: 10 }}
              >
                <input type="hidden" name="article" value={product.article} />
                <input type="hidden" name="warehouse" value={w} />
                <label style={{ flex: 1 }}>
                  <Label>{w === "KYIV" ? "Київ" : "В дорозі"}</Label>
                  <input
                    type="number"
                    name="qty"
                    min={0}
                    defaultValue={w === "KYIV" ? kyiv : transit}
                    style={inputStyle}
                    aria-label={`Наявність: ${w}`}
                  />
                </label>
                <button type="submit" className="btn-ghost" style={{ padding: "8px 14px" }}>
                  Зберегти
                </button>
              </form>
            ))}
          </Panel>
        </div>
      </div>

      {/* ── Editorial text, per locale ─────────────────────────────────────── */}
      <Panel style={{ marginTop: 16 }}>
        <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>
          Описи та SEO
        </h2>
        <p
          style={{
            fontSize: 12,
            margin: "0 0 14px",
            color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
          }}
        >
          Окрема таблиця, якої імпорт не торкається — написане тут не може бути перезаписане
          вивантаженням. Порожній переклад означає підстановку українського значення, а не порожню
          сторінку.
        </p>

        <div style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          {LOCALES.map((l) => (
            <Link
              key={l}
              href={`/admin/catalog/${encodeURIComponent(product.article)}?locale=${l}`}
              className={l === locale ? "btn" : "btn-ghost"}
              style={{ padding: "5px 14px", fontSize: 13, textTransform: "uppercase" }}
            >
              {l}
            </Link>
          ))}
        </div>

        <form action={saveContentAction} key={locale}>
          <input type="hidden" name="article" value={product.article} />
          <input type="hidden" name="locale" value={locale} />

          {locale !== "uk" && (
            <label style={{ display: "block", marginBottom: 14 }}>
              <Label>Назва ({locale})</Label>
              <input
                name="name"
                defaultValue={nameFor}
                placeholder={product.nameUk}
                style={inputStyle}
              />
              <span style={{ fontSize: 12, opacity: 0.65 }}>
                Порожньо — показується українська назва.
              </span>
            </label>
          )}

          <label style={{ display: "block", marginBottom: 14 }}>
            <Label>Опис</Label>
            <textarea
              name="description"
              rows={6}
              defaultValue={content?.description ?? ""}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </label>

          <label style={{ display: "block", marginBottom: 14 }}>
            <Label>SEO title</Label>
            <input name="metaTitle" defaultValue={content?.metaTitle ?? ""} style={inputStyle} />
          </label>

          <label style={{ display: "block", marginBottom: 16 }}>
            <Label>SEO description</Label>
            <textarea
              name="metaDescription"
              rows={3}
              defaultValue={content?.metaDescription ?? ""}
              style={{ ...inputStyle, resize: "vertical" }}
            />
          </label>

          <button type="submit" className="btn" style={{ padding: "9px 18px" }}>
            Зберегти ({locale})
          </button>
        </form>
      </Panel>

      {product.attributes.length > 0 && (
        <Panel style={{ marginTop: 16 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>
            Атрибути з вивантаження
          </h2>
          <div style={{ overflowX: "auto" }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Ключ</th>
                  <th style={thStyle}>Значення</th>
                  <th style={thStyle}>Одиниця</th>
                </tr>
              </thead>
              <tbody>
                {product.attributes.map((a) => (
                  <tr key={a.id}>
                    <td style={{ ...tdStyle, ...monoStyle }}>{a.key}</td>
                    <td style={tdStyle}>{a.value}</td>
                    <td style={tdStyle}>{a.unit ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
