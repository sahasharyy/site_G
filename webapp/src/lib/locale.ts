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
  notFoundTitle: string;
  skipToContent: string;
  consentTitle: string;
  consentText: string;
  consentAccept: string;
  consentDeny: string;
  consentSettings: string;
  categoriesAndFilters: string;
  notFoundBody: string;
  home: string;
  search: string;
  positions: string;
  /** Plural forms of «позиція» for Intl.PluralRules categories (QA: «2 позицій»). */
  positionForms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
  /** Meta descriptions (QA: home, catalogue and categories had none). */
  metaHome: string;
  metaCatalogue: string;
  /** `{name}` is replaced by the category name. */
  metaCategory: string;
  /** `{name}` and `{article}` are replaced. */
  metaProduct: string;
  pages: string;
  admin: string;
  photoPending: string;
  colour: string;
  material: string;
  mounting: string;
  actuation: string;

  // ── Cart and request (C5) ──────────────────────────────────────────────────
  cart: string;
  cartEmpty: string;
  cartEmptyHint: string;
  addToCart: string;
  inCart: string;
  quantity: string;
  remove: string;
  /** The cart's name column, for screen readers. */
  product: string;
  update: string;
  lineTotal: string;
  cartTotal: string;
  cartDropped: string;
  continueShopping: string;
  proceedToRequest: string;
  requestTitle: string;
  requestIntro: string;
  requestContacts: string;
  requestName: string;
  requestPhone: string;
  requestEmail: string;
  requestEmailHint: string;
  requestInvoicing: string;
  requestCompany: string;
  requestEdrpou: string;
  requestDelivery: string;
  requestShipNp: string;
  requestShipCourier: string;
  requestShipPickup: string;
  requestCity: string;
  requestBranch: string;
  requestAddress: string;
  requestComment: string;
  requestSubmit: string;
  requestOptional: string;
  /** Delivery fields: which method needs each one (they are all on the page at once). */
  requestForDelivery: string;
  requestForNp: string;
  requestForCourier: string;
  requestSent: string;
  requestSentBody: string;
  requestNumberLabel: string;
  requestNotAnOrder: string;
  errRequired: string;
  errInvalid: string;
  errTooLong: string;
  errEmptyCart: string;
  errRateLimited: string;
  errWriteFailed: string;
  requestMailSubject: string;
  requestMailGreeting: string;
  requestMailBody: string;
  requestMailTotal: string;
  requestMailClosing: string;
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
  notFoundTitle: "Сторінку не знайдено",
  skipToContent: "Перейти до вмісту",
  consentTitle: "Файли cookie",
  consentText: "Ми просимо дозволу на cookies {platforms}: щоб бачити, як користуються сайтом, і показувати вам нашу рекламу на інших сайтах. Без згоди сайт працює так само. Рішення можна змінити внизу сторінки.",
  consentAccept: "Погоджуюсь",
  consentDeny: "Лише необхідні",
  consentSettings: "Налаштування cookies",
  categoriesAndFilters: "Категорії та фільтри",
  notFoundBody: "Можливо, посилання застаріло або в ньому помилка. Знайдіть позицію за артикулом чи назвою — або перейдіть до каталогу.",
  home: "Головна",
  search: "Знайти",
  positions: "позицій",
  positionForms: { one: "позиція", few: "позиції", many: "позицій", other: "позиції" },
  metaHome: "Сантехнічні системи Geberit: інсталяції, змивні клавіші, трапи, каналізація, запчастини. Пошук за артикулом, ціни й наявність на складі в Києві.",
  metaCatalogue: "Каталог Geberit: інсталяції, змивні клавіші, душові трапи, каналізація, трубопроводи й запчастини — з цінами й наявністю.",
  metaCategory: "{name} Geberit — ціни, наявність на складі в Києві, пошук за артикулом. Заявка на рахунок онлайн.",
  metaProduct: "{name} — артикул {article}. Сантехнічні системи Geberit.",
  pages: "Сторінки",
  admin: "Адміністрування",
  photoPending: "Фото готується",
  colour: "Колір",
  material: "Матеріал",
  mounting: "Тип монтажу",
  actuation: "Привід",

  cart: "Кошик",
  cartEmpty: "Кошик порожній",
  cartEmptyHint: "Знайдіть позицію за артикулом або оберіть у каталозі.",
  addToCart: "У кошик",
  inCart: "у кошику",
  quantity: "Кількість",
  remove: "Прибрати",
  product: "Найменування",
  update: "Оновити",
  lineTotal: "Сума",
  cartTotal: "Разом орієнтовно",
  cartDropped: "Ці позиції більше не доступні і були прибрані з кошика:",
  continueShopping: "Далі до каталогу",
  proceedToRequest: "Оформити заявку",
  requestTitle: "Заявка",
  requestIntro:
    "Сайт не приймає оплату і не виставляє рахунок. Ви залишаєте заявку — менеджер зв'яжеться з вами, узгодить наявність і виставить рахунок.",
  requestContacts: "Контакти",
  requestName: "Ім'я",
  requestPhone: "Телефон",
  requestEmail: "E-mail",
  requestEmailHint: "Якщо вкажете — надішлемо копію заявки.",
  requestInvoicing: "Реквізити для рахунку",
  requestCompany: "Компанія",
  requestEdrpou: "ЄДРПОУ або ІПН",
  requestDelivery: "Доставка",
  requestShipNp: "Нова Пошта",
  requestShipCourier: "Кур'єр",
  requestShipPickup: "Самовивіз",
  requestCity: "Місто",
  requestBranch: "Відділення",
  requestAddress: "Адреса",
  requestComment: "Коментар",
  requestSubmit: "Надіслати заявку",
  requestOptional: "необов'язково",
  requestForDelivery: "для Нової Пошти і кур'єра",
  requestForNp: "для Нової Пошти",
  requestForCourier: "для кур'єра",
  requestSent: "Заявку прийнято",
  requestSentBody: "Менеджер зв'яжеться з вами найближчим часом.",
  requestNumberLabel: "Номер заявки",
  requestNotAnOrder: "Це заявка, а не замовлення. Оплата не проводилась.",
  errRequired: "Заповніть це поле",
  errInvalid: "Перевірте значення",
  errTooLong: "Занадто довго",
  errEmptyCart: "Кошик порожній",
  errRateLimited: "Забагато заявок з цієї адреси. Спробуйте за хвилину.",
  errWriteFailed: "Не вдалося зберегти заявку. Спробуйте ще раз або зателефонуйте нам.",
  requestMailSubject: "Ваша заявка {no}",
  requestMailGreeting: "Вітаємо!",
  requestMailBody:
    "Ми отримали вашу заявку {no}. Менеджер зв'яжеться з вами, щоб узгодити наявність і виставити рахунок.",
  requestMailTotal: "Разом орієнтовно",
  requestMailClosing: "Дякуємо, що обрали нас.",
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
  notFoundTitle: "Page not found",
  skipToContent: "Skip to content",
  consentTitle: "Cookies",
  consentText: "We ask your permission for {platforms} cookies: to see how the site is used and to show you our advertising on other sites. The site works the same without them. You can change your choice at the bottom of the page.",
  consentAccept: "I agree",
  consentDeny: "Necessary only",
  consentSettings: "Cookie settings",
  categoriesAndFilters: "Categories and filters",
  notFoundBody: "The link may be out of date or mistyped. Search by article number or name — or go to the catalogue.",
  home: "Home",
  search: "Search",
  positions: "positions",
  positionForms: { one: "position", other: "positions" },
  metaHome: "Geberit sanitary systems: installation frames, flush plates, shower drains, drainage and spare parts. Search by article number, prices and stock in Kyiv.",
  metaCatalogue: "Geberit catalogue: installation frames, flush plates, shower drains, drainage, piping and spare parts — with prices and availability.",
  metaCategory: "Geberit {name} — prices, stock in Kyiv, search by article number. Request an invoice online.",
  metaProduct: "{name} — article {article}. Geberit sanitary systems.",
  pages: "Pages",
  admin: "Administration",
  photoPending: "Photo pending",
  colour: "Colour",
  material: "Material",
  mounting: "Mounting",
  actuation: "Actuation",

  cart: "Cart",
  cartEmpty: "The cart is empty",
  cartEmptyHint: "Find a position by article number, or pick one from the catalogue.",
  addToCart: "Add to cart",
  inCart: "in the cart",
  quantity: "Quantity",
  remove: "Remove",
  product: "Product",
  update: "Update",
  lineTotal: "Line total",
  cartTotal: "Indicative total",
  cartDropped: "These positions are no longer available and were removed from the cart:",
  continueShopping: "Back to the catalogue",
  proceedToRequest: "Send a request",
  requestTitle: "Request",
  requestIntro:
    "The site takes no payment and issues no invoice. You leave a request \u2014 a manager will contact you, confirm availability and raise the invoice.",
  requestContacts: "Contact details",
  requestName: "Name",
  requestPhone: "Phone",
  requestEmail: "E-mail",
  requestEmailHint: "If you give one, we will send you a copy of the request.",
  requestInvoicing: "Invoicing details",
  requestCompany: "Company",
  requestEdrpou: "EDRPOU or tax number",
  requestDelivery: "Delivery",
  requestShipNp: "Nova Poshta",
  requestShipCourier: "Courier",
  requestShipPickup: "Collection",
  requestCity: "City",
  requestBranch: "Branch",
  requestAddress: "Address",
  requestComment: "Comment",
  requestSubmit: "Send the request",
  requestOptional: "optional",
  requestForDelivery: "for Nova Poshta and courier",
  requestForNp: "for Nova Poshta",
  requestForCourier: "for courier delivery",
  requestSent: "Request received",
  requestSentBody: "A manager will be in touch shortly.",
  requestNumberLabel: "Request number",
  requestNotAnOrder: "This is a request, not an order. No payment has been taken.",
  errRequired: "Please fill this in",
  errInvalid: "Please check this value",
  errTooLong: "Too long",
  errEmptyCart: "The cart is empty",
  errRateLimited: "Too many requests from this address. Please try again in a minute.",
  errWriteFailed: "The request could not be saved. Please try again, or call us.",
  requestMailSubject: "Your request {no}",
  requestMailGreeting: "Hello,",
  requestMailBody:
    "We have received your request {no}. A manager will contact you to confirm availability and raise the invoice.",
  requestMailTotal: "Indicative total",
  requestMailClosing: "Thank you for choosing us.",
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
  notFoundTitle: "Страница не найдена",
  skipToContent: "Перейти к содержимому",
  consentTitle: "Файлы cookie",
  consentText: "Мы просим разрешения на cookies {platforms}: чтобы видеть, как пользуются сайтом, и показывать вам нашу рекламу на других сайтах. Без согласия сайт работает так же. Решение можно изменить внизу страницы.",
  consentAccept: "Согласен",
  consentDeny: "Только необходимые",
  consentSettings: "Настройки cookies",
  categoriesAndFilters: "Категории и фильтры",
  notFoundBody: "Возможно, ссылка устарела или в ней ошибка. Найдите позицию по артикулу или названию — или перейдите в каталог.",
  home: "Главная",
  search: "Найти",
  positions: "позиций",
  positionForms: { one: "позиция", few: "позиции", many: "позиций", other: "позиции" },
  metaHome: "Сантехнические системы Geberit: инсталляции, клавиши смыва, трапы, канализация, запчасти. Поиск по артикулу, цены и наличие на складе в Киеве.",
  metaCatalogue: "Каталог Geberit: инсталляции, клавиши смыва, душевые трапы, канализация, трубопроводы и запчасти — с ценами и наличием.",
  metaCategory: "{name} Geberit — цены, наличие на складе в Киеве, поиск по артикулу. Заявка на счёт онлайн.",
  metaProduct: "{name} — артикул {article}. Сантехнические системы Geberit.",
  pages: "Страницы",
  admin: "Администрирование",
  photoPending: "Фото готовится",
  colour: "Цвет",
  material: "Материал",
  mounting: "Тип монтажа",
  actuation: "Привод",

  cart: "Корзина",
  cartEmpty: "Корзина пуста",
  cartEmptyHint: "Найдите позицию по артикулу или выберите в каталоге.",
  addToCart: "В корзину",
  inCart: "в корзине",
  quantity: "Количество",
  remove: "Убрать",
  product: "Наименование",
  update: "Обновить",
  lineTotal: "Сумма",
  cartTotal: "Итого ориентировочно",
  cartDropped: "Эти позиции больше недоступны и были убраны из корзины:",
  continueShopping: "Дальше в каталог",
  proceedToRequest: "Оформить заявку",
  requestTitle: "Заявка",
  requestIntro:
    "Сайт не принимает оплату и не выставляет счёт. Вы оставляете заявку \u2014 менеджер свяжется с вами, согласует наличие и выставит счёт.",
  requestContacts: "Контакты",
  requestName: "Имя",
  requestPhone: "Телефон",
  requestEmail: "E-mail",
  requestEmailHint: "Если укажете \u2014 пришлём копию заявки.",
  requestInvoicing: "Реквизиты для счёта",
  requestCompany: "Компания",
  requestEdrpou: "ЕГРПОУ или ИНН",
  requestDelivery: "Доставка",
  requestShipNp: "Новая Почта",
  requestShipCourier: "Курьер",
  requestShipPickup: "Самовывоз",
  requestCity: "Город",
  requestBranch: "Отделение",
  requestAddress: "Адрес",
  requestComment: "Комментарий",
  requestSubmit: "Отправить заявку",
  requestOptional: "необязательно",
  requestForDelivery: "для Новой Почты и курьера",
  requestForNp: "для Новой Почты",
  requestForCourier: "для курьера",
  requestSent: "Заявка принята",
  requestSentBody: "Менеджер свяжется с вами в ближайшее время.",
  requestNumberLabel: "Номер заявки",
  requestNotAnOrder: "Это заявка, а не заказ. Оплата не проводилась.",
  errRequired: "Заполните это поле",
  errInvalid: "Проверьте значение",
  errTooLong: "Слишком длинно",
  errEmptyCart: "Корзина пуста",
  errRateLimited: "Слишком много заявок с этого адреса. Попробуйте через минуту.",
  errWriteFailed: "Не удалось сохранить заявку. Попробуйте ещё раз или позвоните нам.",
  requestMailSubject: "Ваша заявка {no}",
  requestMailGreeting: "Здравствуйте!",
  requestMailBody:
    "Мы получили вашу заявку {no}. Менеджер свяжется с вами, чтобы согласовать наличие и выставить счёт.",
  requestMailTotal: "Итого ориентировочно",
  requestMailClosing: "Спасибо, что выбрали нас.",
};

const DICTIONARIES: Record<Locale, Dictionary> = { uk, en, ru };

export function dictionary(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** BCP 47 tags for Intl formatting. */
export const INTL_LOCALE: Record<Locale, string> = { uk: "uk-UA", en: "en-GB", ru: "ru-UA" };

/** «1 позиція», «2 позиції», «5 позицій», «21 позиція» — in each language's own rules. */
export function countPositions(n: number, locale: Locale): string {
  const forms = dictionary(locale).positionForms;
  const rule = new Intl.PluralRules(INTL_LOCALE[locale]).select(n);
  return `${n} ${forms[rule] ?? forms.other}`;
}

/**
 * Units as the feed spells them (Ukrainian) and as each language writes them.
 * Russian writes these the same way; English does not (QA: «/ шт», «1120 мм»
 * on English pages).
 */
const UNIT_EN: Record<string, string> = {
  шт: "pcs", компл: "set", упак: "pack", м: "m", мм: "mm", см: "cm", кг: "kg", г: "g", л: "l",
  "л/с": "l/s", "л/хв": "l/min", бар: "bar", "м²": "m²", "м³": "m³", Вт: "W", В: "V",
};
export function unitLabel(unit: string, locale: Locale): string {
  return locale === "en" ? (UNIT_EN[unit] ?? unit) : unit;
}

export function fillTemplate(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
}
