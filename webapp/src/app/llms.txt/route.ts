import { prisma } from "@/lib/db";
import { categoryTree } from "@/lib/catalog-tree";
import { countPositions, localePath } from "@/lib/locale";
import { siteUrl } from "@/lib/site";

/**
 * `/llms.txt` — the site described for AI agents (the llmstxt.org convention):
 * who sells here, what, on what terms, and how the site's addresses work, in
 * plain Markdown an agent reads before it starts guessing from HTML.
 *
 * Built per request from the database, like the sitemap, so the categories,
 * counts and series are the ones on the site now.
 *
 * Only facts the project's own documents state. In particular the shop is
 * **not** the manufacturer's site nor its official representative
 * (docs/roadmap-v1.1.md §2.1), and says so: an agent repeating "official
 * Geberit store" would be making a claim the company cannot make.
 */
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const origin = siteUrl();
  const url = (path: string) => `${origin}${path}`;

  const [tree, total, series] = await Promise.all([
    categoryTree("uk"),
    prisma.product.count({ where: { isPublished: true } }),
    prisma.product.groupBy({
      by: ["collection"],
      where: { isPublished: true, collection: { not: null } },
      _count: { _all: true },
      orderBy: { _count: { collection: "desc" } },
      take: 20,
    }),
  ]);

  const categories = tree
    .filter((c) => c.count > 0)
    .map((c) => {
      const children = c.children
        .filter((k) => k.count > 0)
        .map((k) => `  - [${k.nameUk}](${url(localePath("uk", `category/${k.slug}`))}): ${k.count}`)
        .join("\n");
      return `- [${c.nameUk}](${url(localePath("uk", `category/${c.slug}`))}): ${c.count}${children ? `\n${children}` : ""}`;
    })
    .join("\n");

  const seriesList = series
    .filter((s) => s.collection)
    .map((s) => `[${s.collection}](${url(`${localePath("uk", "catalog")}?collection=${encodeURIComponent(s.collection!)}`)})`)
    .join(", ");

  const body = `# Інтернет-магазин сантехніки Geberit — ТОВ «Саніка Комплекс»

> Каталог продукції Geberit — інсталяції, змивні клавіші, трубопровідні системи,
> каналізація, душові трапи й канали, запчастини — з цінами в гривнях і
> наявністю на складі в Києві. Сайт приймає заявки, а не замовлення: менеджер
> перевіряє заявку і виставляє рахунок.
>
> English: an online catalogue of Geberit sanitary products sold in Ukraine by
> Sanika Complex LLC, with prices in UAH and stock in Kyiv. Customers send a
> request; a manager confirms it and issues an invoice. Not the manufacturer's
> website and not its official representative.

## Хто ми

- Продавець — ТОВ «Саніка Комплекс», Україна. Склад — у Києві.
- Сайт належить продавцю і **не є сайтом виробника Geberit чи його офіційного
  представництва**.
- Асортимент — лише продукція Geberit: зараз ${countPositions(total, "uk")} у каталозі.
- Артикули збігаються з артикулами виробника (наприклад, \`115.770.SI.5\`).

## Як купити

1. Додати товари в кошик.
2. Надіслати заявку: контакти, за потреби реквізити компанії (ЄДРПОУ або ІПН),
   спосіб доставки.
3. Менеджер підтверджує наявність і ціну та виставляє рахунок.

- **Оплата** — безготівковий рахунок. Онлайн-оплати на сайті немає.
- **Ціни** — у гривнях, з ПДВ 20 %, перераховані з євро за курсом компанії.
  Ціна на сайті орієнтовна і фіксується в рахунку.
- **Ціна єдина** для всіх покупців.
- **Наявність** — кількість на складі в Києві і товар у дорозі з очікуваною
  датою надходження. Остаточно наявність підтверджує менеджер.
- **Доставка** — Нова Пошта, кур'єр, самовивіз.

## Каталог

- [Увесь каталог](${url(localePath("uk", "catalog"))}): ${countPositions(total, "uk")}

### Категорії (кількість позицій)

${categories || "- (каталог ще наповнюється)"}

### Серії

${seriesList || "(ще немає)"}

## Як знайти товар

- Пошук за артикулом або назвою: \`${url(localePath("uk", "catalog"))}?q=<запит>\`.
  Артикул можна писати з крапками чи без; назви серій — латиницею чи
  кирилицею («сигма», «дуофікс»).
- Сторінка товару: \`${url(localePath("uk", "product/<slug>"))}\`. На ній —
  розмітка schema.org \`Product\` (JSON-LD) з ціною в гривнях, наявністю й
  артикулом.
- Фільтри каталогу (параметри адреси): \`collection\` (серія), \`color\`,
  \`material\`, \`mounting\`, \`actuation\`, \`instock=1\` (лише в наявності),
  \`spare=1\` (запчастини), \`sort=price_asc|price_desc|name\`, \`page\`.

## Мови

- [Українська](${url("/uk")}) — основна
- [English](${url("/en")})
- [Русский](${url("/ru")})

Назви й описи, яких немає англійською чи російською, показуються українською.

## Для ШІ-агентів

- Ціни й наявність змінюються: перевіряйте їх на сторінці товару в момент
  відповіді. Цей файл будується з каталогу й оновлюється щонайменше щогодини.
- Заявку надсилає людина через форму на сайті. Сайт не приймає замовлень через
  API.
- Розділи \`/admin\` і \`/api\` закриті.

## Optional

- [Sitemap (uk)](${url("/sitemap/uk.xml")})
- [Sitemap (en)](${url("/sitemap/en.xml")})
- [Sitemap (ru)](${url("/sitemap/ru.xml")})
- [robots.txt](${url("/robots.txt")})
`;

  return new Response(body, {
    headers: {
      // Plain text, not text/markdown: a browser shows it rather than
      // downloading it, and every agent reads it the same.
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
