/**
 * Locales (CLAUDE.md, "Інваріанти мов").
 *
 * Three locales on path prefixes: /uk/, /en/, /ru/. Ukrainian is the default
 * and the canonical one.
 *
 * **The language is decided by the path prefix and by nothing else.** Not
 * `Accept-Language`, not geolocation, not a cookie. Automatic redirects on
 * either are the classic way to fall out of an index: a crawler arriving from
 * one country gets bounced to a URL it did not ask for, and the page it wanted
 * never gets indexed. A visitor changes language by following a link, which is
 * a deliberate act and produces a URL they can share.
 */

export const LOCALES = ["uk", "en", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

/** Ukrainian is canonical — also the answer required by the state language law. */
export const DEFAULT_LOCALE: Locale = "uk";

export function isLocale(value: string | undefined): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Human names for the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = {
  uk: "Українська",
  en: "English",
  ru: "Русский",
};

/** `hreflang` values. `x-default` points at the Ukrainian version. */
export const HREFLANG: Record<Locale, string> = { uk: "uk", en: "en", ru: "ru" };

/** Prefix a path with a locale: `/uk/catalog`. */
export function localePath(locale: Locale, path = ""): string {
  const clean = path.replace(/^\/+/, "");
  return clean ? `/${locale}/${clean}` : `/${locale}`;
}

/**
 * The same page in every locale, for `hreflang` and the language switcher.
 *
 * Returned for all three regardless of whether a translation exists: a missing
 * translation falls back to Ukrainian, so the page is never empty and the
 * alternate is never a dead link.
 */
export function localeAlternates(path: string, origin = ""): Record<string, string> {
  const alternates: Record<string, string> = {};
  for (const l of LOCALES) alternates[HREFLANG[l]] = `${origin}${localePath(l, path)}`;
  alternates["x-default"] = `${origin}${localePath(DEFAULT_LOCALE, path)}`;
  return alternates;
}

/**
 * Pick a translated value, falling back to Ukrainian.
 *
 * The contract is explicit that a missing translation is replaced by the
 * Ukrainian value and that an empty page is never served. Every read of a
 * translatable field goes through here so that rule lives in one place.
 */
export function pickTranslation(
  values: { uk: string; en?: string | null; ru?: string | null },
  locale: Locale
): string {
  if (locale === "uk") return values.uk;
  const translated = locale === "en" ? values.en : values.ru;
  return translated && translated.trim() !== "" ? translated : values.uk;
}

// ── Interface strings ────────────────────────────────────────────────────────

export interface Dictionary {
  catalogue: string;
  categories: string;
  filters: string;
  reset: string;
  sort: string;
  sortRelevance: string;
  sortPriceAsc: string;
  sortPriceDesc: string;
  sortName: string;
  found: string;
  nothingFound: string;
  widened: string;
  otherFinishes: string;
  inStock: string;
  inTransit: string;
  onOrder: string;
  onOrderBy: string;
  article: string;
  specs: string;
  documents: string;
  compatible: string;
  indicativePrice: string;
  vatIncluded: string;
  discontinued: string;
  replacedBy: string;
  searchPlaceholder: string;
  search: string;
  positions: string;
  pages: string;
  admin: string;
  photoPending: string;
  colour: string;
  material: string;
  mounting: string;
  actuation: string;
}

const uk: Dictionary = {
  catalogue: "Каталог",
  categories: "Категорії",
  filters: "Фільтри",
  reset: "Скинути",
  sort: "Сортування",
  sortRelevance: "За релевантністю",
  sortPriceAsc: "Дешевші спершу",
  sortPriceDesc: "Дорожчі спершу",
  sortName: "За назвою",
  found: "Знайдено",
  nothingFound: "Нічого не знайдено. Спробуйте інший артикул або скиньте фільтри.",
  widened: "За вашими фільтрами нічого не знайшлося — показано ширшу вибірку.",
  otherFinishes: "Такого артикула немає — показано інші виконання цього виробу.",
  inStock: "В наявності",
  inTransit: "В дорозі",
  onOrder: "Під замовлення",
  onOrderBy: "очікується",
  article: "Артикул",
  specs: "Характеристики",
  documents: "Документи",
  compatible: "Сумісні позиції",
  indicativePrice: "Ціна орієнтовна і фіксується в момент виставлення рахунку.",
  vatIncluded: "у тому числі ПДВ 20 %",
  discontinued: "Цю позицію знято з виробництва.",
  replacedBy: "Актуальна заміна",
  searchPlaceholder: "Артикул або назва…",
  search: "Знайти",
  positions: "позицій",
  pages: "Сторінки",
  admin: "Адміністрування",
  photoPending: "Фото готується",
  colour: "Колір",
  material: "Матеріал",
  mounting: "Тип монтажу",
  actuation: "Привід",
};

const en: Dictionary = {
  catalogue: "Catalogue",
  categories: "Categories",
  filters: "Filters",
  reset: "Reset",
  sort: "Sort",
  sortRelevance: "Relevance",
  sortPriceAsc: "Cheapest first",
  sortPriceDesc: "Dearest first",
  sortName: "By name",
  found: "Found",
  nothingFound: "Nothing found. Try another article number, or clear the filters.",
  widened: "Nothing matched those filters — showing a wider selection.",
  otherFinishes: "No such article — showing the other finishes of this product.",
  inStock: "In stock",
  inTransit: "In transit",
  onOrder: "To order",
  onOrderBy: "expected",
  article: "Article",
  specs: "Specifications",
  documents: "Documents",
  compatible: "Compatible items",
  indicativePrice: "The price is indicative and is fixed when the invoice is issued.",
  vatIncluded: "VAT 20 % included",
  discontinued: "This position has been discontinued.",
  replacedBy: "Replaced by",
  searchPlaceholder: "Article number or name…",
  search: "Search",
  positions: "positions",
  pages: "Pages",
  admin: "Administration",
  photoPending: "Photo pending",
  colour: "Colour",
  material: "Material",
  mounting: "Mounting",
  actuation: "Actuation",
};

const ru: Dictionary = {
  catalogue: "Каталог",
  categories: "Категории",
  filters: "Фильтры",
  reset: "Сбросить",
  sort: "Сортировка",
  sortRelevance: "По релевантности",
  sortPriceAsc: "Сначала дешёвые",
  sortPriceDesc: "Сначала дорогие",
  sortName: "По названию",
  found: "Найдено",
  nothingFound: "Ничего не найдено. Попробуйте другой артикул или сбросьте фильтры.",
  widened: "По вашим фильтрам ничего не нашлось — показана более широкая выборка.",
  otherFinishes: "Такого артикула нет — показаны другие исполнения этого изделия.",
  inStock: "В наличии",
  inTransit: "В пути",
  onOrder: "Под заказ",
  onOrderBy: "ожидается",
  article: "Артикул",
  specs: "Характеристики",
  documents: "Документы",
  compatible: "Совместимые позиции",
  indicativePrice: "Цена ориентировочная и фиксируется в момент выставления счёта.",
  vatIncluded: "в том числе НДС 20 %",
  discontinued: "Эта позиция снята с производства.",
  replacedBy: "Актуальная замена",
  searchPlaceholder: "Артикул или название…",
  search: "Найти",
  positions: "позиций",
  pages: "Страницы",
  admin: "Администрирование",
  photoPending: "Фото готовится",
  colour: "Цвет",
  material: "Материал",
  mounting: "Тип монтажа",
  actuation: "Привод",
};

const DICTIONARIES: Record<Locale, Dictionary> = { uk, en, ru };

export function dictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** BCP 47 tags for Intl formatting. */
export const INTL_LOCALE: Record<Locale, string> = { uk: "uk-UA", en: "en-GB", ru: "ru-UA" };
