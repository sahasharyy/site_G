export type Lang = "ua" | "en";

export function plur(n: number, a: string, b: string, c: string): string {
  n = Math.abs(n) % 100;
  const n1 = n % 10;
  if (n > 10 && n < 20) return c;
  if (n1 > 1 && n1 < 5) return b;
  if (n1 === 1) return a;
  return c;
}

export interface Translations {
  shop: string; cart: string; find: string; home: string; search: string; heroSearch: string;
  heroKicker: string; heroTitle: string; heroSub: string; trust1: string; trust2: string;
  catsHeading: string; featuredHeading: string; categoriesWord: string; price: string;
  promoKicker: string; promoTitle: string; promoSub: string; promoCta: string;
  sort: string; sortPopular: string; sortPriceAsc: string; sortPriceDesc: string;
  results: (n: number) => string; empty: string;
  details: string; addToCart: string; taxNote: string; stock: string; delivery: string; finishW: string;
  specs: string; related: string; summary: string; subtotal: string; deliveryW: string; total: string;
  checkout: string; continue: string; emptyCart: string;
  contact: string; name: string; phone: string; email: string; city: string; branch: string;
  shipNP: string; shipCourier: string; shipPickup: string; payment: string; payCard: string; payCash: string;
  placeOrder: string; demoNote: string;
  confirmTitle: string; confirmSub: string; orderNo: string;
  added: string; free: string; footerTagline: string; footerNote: string;
  wishW: string; compareW: string; storesW: string; bundlesW: string; warrantyW: string;
  compareAdd: string; compareRemove: string; addBundle: string; save: string; inSet: string; bundleGift: string;
  wishEmpty: string; compareEmpty: string;
  compareBar: (n: number) => string; viewCart: string; clearW: string; removeW: string;
  popularQ: string; recentQ: string; miniEmpty: string;
  storesIntro: string; storeHours: string; hoursW: string; phoneW: string; allCities: string;
  warrantyIntro: string; filtersW: string; resetFilters: string;
  promoW: string; promoPh: string; applyW: string; discountW: string; promoErr: string; promoOk: string;
  ordersW: string; reviewsW: string; writeReviewW: string; noReviewsW: string; basedOnW: (n: number) => string;
  trackW: string; trackPh: string; ordersEmpty: string; orderW: string; statusW: string; outOfStockW: string; preorderW: string;
  steps: string[];
  wProduct: string; wSerial: string; wDate: string; wDealer: string; chooseW: string;
  registerW: string; warrantyDone: string; warrantyNoW: string; warrantySub: string; registerAnotherW: string;
  perM: string;
  material: string; color: string; size: string; mount: string; warranty: string;
  allProducts: string; categories: (n: number) => string; items: (n: number) => string;
  yourWishlistTitle: string; yourCompareTitle: string; loading: string;
  onlyLeft: (n: number) => string; inStock: string; preorderShips: string;
  saved: string; saveW: string;
  adminTitle: string; adminLogin: string; adminPassword: string; adminLogout: string; adminWrongPassword: string;
  quantity: string;
  searchLabel: string;
}

export const TR: Record<Lang, Translations> = {
  ua: {
    shop: "Онлайн-магазин", cart: "Кошик", find: "Знайти", home: "Головна", search: "Пошук виробів…", heroSearch: "Артикул або назва виробу…",
    heroKicker: "Сантехніка Geberit · Офіційний магазин", heroTitle: "Опануйте воду у власній ванній",
    heroSub: "Оригінальні інсталяції, змивні клавіші, унітази-біде та системи Geberit — з доставкою по Україні та довічною гарантією на кераміку.",
    trust1: "Оригінальна продукція", trust2: "Доставка по Україні",
    catsHeading: "Категорії виробів", featuredHeading: "Популярні вироби", categoriesWord: "Категорії", price: "Ціна",
    promoKicker: "Акційні комплекти", promoTitle: "Інсталяція + клавіша у комплекті", promoSub: "Готові рішення Geberit Duofix зі змивними клавішами Sigma — вигідніше, ніж окремо.", promoCta: "Переглянути акції",
    sort: "Сортування", sortPopular: "За популярністю", sortPriceAsc: "Ціна: спочатку дешевші", sortPriceDesc: "Ціна: спочатку дорожчі",
    results: (n: number) => n + " " + plur(n, "виріб", "вироби", "виробів"), empty: "За вашим запитом виробів не знайдено.",
    details: "Детальніше", addToCart: "Додати в кошик", taxNote: "з ПДВ", stock: "В наявності", delivery: "Доставка 1–3 дні", finishW: "Оздоблення",
    specs: "Технічні характеристики", related: "Схожі вироби", summary: "Разом", subtotal: "Товари", deliveryW: "Доставка", total: "До сплати",
    checkout: "Оформити замовлення", continue: "Продовжити покупки", emptyCart: "У кошику поки порожньо.",
    contact: "Контактні дані", name: "Ім'я та прізвище", phone: "Телефон", email: "E-mail", city: "Місто", branch: "Відділення / адреса",
    shipNP: "Нова Пошта", shipCourier: "Кур'єр", shipPickup: "Самовивіз", payment: "Оплата", payCard: "Оплата карткою онлайн", payCash: "Готівкою при отриманні",
    placeOrder: "Підтвердити замовлення", demoNote: "Це демонстраційний прототип — оплата не стягується.",
    confirmTitle: "Замовлення прийнято", confirmSub: "Дякуємо! Ми зв'яжемося з вами для підтвердження доставки найближчим часом.", orderNo: "Номер замовлення",
    added: "Додано в кошик", free: "Безкоштовно", footerTagline: "Официальний онлайн-магазин сантехнічних систем Geberit в Україні.", footerNote: "© 2026 Geberit · Демо-прототип",
    wishW: "Обране", compareW: "Порівняння", storesW: "Магазини", bundlesW: "Акційні комплекти", warrantyW: "Гарантія",
    compareAdd: "Порівняти", compareRemove: "Прибрати", addBundle: "Додати комплект", save: "Економія", inSet: "У комплекті", bundleGift: "Готовий комплект",
    wishEmpty: "У списку обраного поки порожньо.", compareEmpty: "Додайте щонайменше два товари, щоб порівняти характеристики.",
    compareBar: (n: number) => n + " " + plur(n, "товар", "товари", "товарів") + " у порівнянні", viewCart: "Переглянути кошик", clearW: "Очистити", removeW: "Видалити",
    popularQ: "Популярні запити", recentQ: "Останні запити", miniEmpty: "Кошик порожній",
    storesIntro: "Оберіть місто, щоб знайти найближчий шоурум Geberit та офіційного дилера.", storeHours: "Пн–Сб 10:00–20:00", hoursW: "Графік", phoneW: "Телефон", allCities: "Усі міста",
    warrantyIntro: "Зареєструйте керамічний виріб Geberit, щоб активувати довічну гарантію.", filtersW: "Характеристики", resetFilters: "Скинути фільтри",
    promoW: "Промокод", promoPh: "Введіть промокод", applyW: "Застосувати", discountW: "Знижка", promoErr: "Промокод недійсний", promoOk: "Промокод застосовано",
    ordersW: "Мої замовлення", reviewsW: "Відгуки", writeReviewW: "Написати відгук", noReviewsW: "Відгуків поки немає. Станьте першим!", basedOnW: (n: number) => "на основі " + n + " " + plur(n, "відгуку", "відгуків", "відгуків"),
    trackW: "Відстежити замовлення", trackPh: "Номер замовлення (GB-…)", ordersEmpty: "У вас поки немає замовлень.", orderW: "Замовлення", statusW: "Статус", outOfStockW: "Немає в наявності", preorderW: "Під замовлення",
    steps: ["Прийнято", "Комплектується", "Відправлено", "Доставлено"],
    wProduct: "Виріб", wSerial: "Артикул / серійний номер", wDate: "Дата купівлі", wDealer: "Продавець / магазин", chooseW: "Оберіть виріб",
    registerW: "Зареєструвати гарантію", warrantyDone: "Гарантію зареєстровано", warrantyNoW: "Номер реєстрації", warrantySub: "Дякуємо! Вашу довічну гарантію на кераміку Geberit активовано.", registerAnotherW: "Зареєструвати інший виріб",
    perM: "/м",
    material: "Матеріал", color: "Колір", size: "Розміри", mount: "Монтаж", warranty: "Гарантія",
    allProducts: "Усі вироби", categories: (n: number) => n + " " + plur(n, "категорія", "категорії", "категорій"), items: (n: number) => n + " " + plur(n, "виріб", "вироби", "виробів"),
    yourWishlistTitle: "Обране", yourCompareTitle: "Порівняння", loading: "Завантаження…",
    onlyLeft: (n: number) => "Залишилось " + n + " шт", inStock: "В наявності", preorderShips: "Під замовлення · 2–3 тижні",
    saved: "В обраному", saveW: "В обране",
    adminTitle: "Адмін-панель Geberit", adminLogin: "Увійти", adminPassword: "Пароль", adminLogout: "Вийти", adminWrongPassword: "Невірний пароль",
    quantity: "Кількість",
    searchLabel: "Пошук:",
  },
  en: {
    shop: "Online store", cart: "Cart", find: "Search", home: "Home", search: "Search products…", heroSearch: "Article no. or product name…",
    heroKicker: "Geberit sanitary · Official store", heroTitle: "Master water in your own bathroom",
    heroSub: "Original Geberit installation frames, flush plates, shower toilets and systems — delivered across Ukraine, with a lifetime warranty on ceramics.",
    trust1: "Genuine products", trust2: "Delivery across Ukraine",
    catsHeading: "Product categories", featuredHeading: "Popular products", categoriesWord: "Categories", price: "Price",
    promoKicker: "Promo bundles", promoTitle: "Frame + plate, bundled", promoSub: "Ready-made Geberit Duofix sets with Sigma flush plates — better value than buying separately.", promoCta: "View promos",
    sort: "Sort", sortPopular: "By popularity", sortPriceAsc: "Price: low to high", sortPriceDesc: "Price: high to low",
    results: (n: number) => n + " " + (n === 1 ? "product" : "products"), empty: "No products match your search.",
    details: "Details", addToCart: "Add to cart", taxNote: "incl. VAT", stock: "In stock", delivery: "Delivery in 1–3 days", finishW: "Finish",
    specs: "Technical specifications", related: "Related products", summary: "Summary", subtotal: "Items", deliveryW: "Delivery", total: "Total",
    checkout: "Checkout", continue: "Continue shopping", emptyCart: "Your cart is empty for now.",
    contact: "Contact details", name: "Full name", phone: "Phone", email: "E-mail", city: "City", branch: "Branch / address",
    shipNP: "Nova Poshta", shipCourier: "Courier", shipPickup: "Pickup", payment: "Payment", payCard: "Pay by card online", payCash: "Cash on delivery",
    placeOrder: "Confirm order", demoNote: "This is a demo prototype — no payment is charged.",
    confirmTitle: "Order received", confirmSub: "Thank you! We will contact you shortly to confirm delivery.", orderNo: "Order number",
    added: "Added to cart", free: "Free", footerTagline: "The official Geberit sanitary systems online store in Ukraine.", footerNote: "© 2026 Geberit · Demo prototype",
    wishW: "Wishlist", compareW: "Compare", storesW: "Stores", bundlesW: "Promo bundles", warrantyW: "Warranty",
    compareAdd: "Compare", compareRemove: "Remove", addBundle: "Add bundle", save: "You save", inSet: "In this set", bundleGift: "Ready-made set",
    wishEmpty: "Your wishlist is empty for now.", compareEmpty: "Add at least two products to compare their specifications.",
    compareBar: (n: number) => n + " " + (n === 1 ? "product" : "products") + " in compare", viewCart: "View cart", clearW: "Clear", removeW: "Remove",
    popularQ: "Popular searches", recentQ: "Recent searches", miniEmpty: "Your cart is empty",
    storesIntro: "Pick a city to find your nearest Geberit showroom and authorised dealer.", storeHours: "Mon–Sat 10:00–20:00", hoursW: "Hours", phoneW: "Phone", allCities: "All cities",
    warrantyIntro: "Register a Geberit ceramic product to activate its lifetime warranty.", filtersW: "Characteristics", resetFilters: "Reset filters",
    promoW: "Promo code", promoPh: "Enter promo code", applyW: "Apply", discountW: "Discount", promoErr: "Invalid promo code", promoOk: "Promo code applied",
    ordersW: "My orders", reviewsW: "Reviews", writeReviewW: "Write a review", noReviewsW: "No reviews yet. Be the first!", basedOnW: (n: number) => "based on " + n + " review" + (n === 1 ? "" : "s"),
    trackW: "Track order", trackPh: "Order number (GB-…)", ordersEmpty: "You have no orders yet.", orderW: "Order", statusW: "Status", outOfStockW: "Out of stock", preorderW: "Pre-order",
    steps: ["Received", "Packing", "Shipped", "Delivered"],
    wProduct: "Product", wSerial: "Article / serial number", wDate: "Purchase date", wDealer: "Dealer / store", chooseW: "Choose a product",
    registerW: "Register warranty", warrantyDone: "Warranty registered", warrantyNoW: "Registration number", warrantySub: "Thank you! Your Geberit lifetime ceramic warranty is now active.", registerAnotherW: "Register another product",
    perM: "/m",
    material: "Material", color: "Color", size: "Dimensions", mount: "Mounting", warranty: "Warranty",
    allProducts: "All products", categories: (n: number) => n + " categories", items: (n: number) => n + " items",
    yourWishlistTitle: "Wishlist", yourCompareTitle: "Compare", loading: "Loading…",
    onlyLeft: (n: number) => "Only " + n + " left", inStock: "In stock", preorderShips: "Pre-order · ships in 2–3 weeks",
    saved: "Saved", saveW: "Save",
    adminTitle: "Geberit Admin", adminLogin: "Log in", adminPassword: "Password", adminLogout: "Log out", adminWrongPassword: "Wrong password",
    quantity: "Quantity",
    searchLabel: "Search:",
  },
};

const SPEC_KEYS = ["material", "color", "size", "mount", "warranty"] as const;
type SpecKey = (typeof SPEC_KEYS)[number];

function isSpecKey(key: string): key is SpecKey {
  return (SPEC_KEYS as readonly string[]).includes(key);
}

export function specLabel(lang: Lang, key: string): string {
  return isSpecKey(key) ? TR[lang][key] : key;
}
