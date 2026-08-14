import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { scryptSync, randomBytes } from "crypto";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set — cannot seed. Copy .env.example to .env first.");
}
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

type Loc = { ua: string; en: string };
type SpecDef = { k: string; v: Loc };
type FinishDef = { ua: string; en: string; sw: string };

function sp(k: string, v: Loc): SpecDef {
  return { k, v };
}

const CATS = [
  { id: "flush", ua: "Змивні клавіші", en: "Flush plates" },
  { id: "frames", ua: "Інсталяції Duofix", en: "Installation frames" },
  { id: "wc", ua: "Унітази та біде", en: "Toilets & bidets" },
  { id: "basin", ua: "Місце для вмивання", en: "Washbasins & taps" },
  { id: "shower", ua: "Душ та водовідведення", en: "Showers & drainage" },
  { id: "piping", ua: "Трубопровідні системи", en: "Piping systems" },
];

const PRODUCTS: Array<{
  id: string;
  cat: string;
  sku: string;
  name: string;
  price: number;
  pop: number;
  badge: string | null;
  unit?: string;
  finishes?: FinishDef[];
  line: Loc;
  desc: Loc;
  specs: SpecDef[];
}> = [
  {
    id: "sigma50", cat: "flush", sku: "115.788.11", name: "Sigma50", price: 6490, pop: 98, badge: "new",
    finishes: [
      { ua: "Хром глянець", en: "Gloss chrome", sw: "linear-gradient(135deg,#e8ebee,#a9b0b8 55%,#d5d9dd)" },
      { ua: "Хром мат", en: "Matt chrome", sw: "linear-gradient(135deg,#cfd3d7,#a3a8ad)" },
      { ua: "Чорний мат", en: "Matt black", sw: "#2b2b2d" },
      { ua: "Білий альпін", en: "Alpine white", sw: "#f4f4f5" },
    ],
    line: { ua: "Металева змивна клавіша, подвійний змив", en: "Metal dual-flush plate" },
    desc: { ua: "Клавіша Sigma50 з індивідуальним дизайном: змінні накладки, метал і скло. Подвійний змив 3/6 л.", en: "Sigma50 with customisable design: interchangeable covers in metal and glass. Dual flush 3/6 L." },
    specs: [
      sp("material", { ua: "Метал / скло", en: "Metal / glass" }),
      sp("color", { ua: "Хром глянець", en: "Gloss chrome" }),
      sp("mount", { ua: "Прихований, до Duofix", en: "Concealed, for Duofix" }),
      sp("warranty", { ua: "5 років", en: "5 years" }),
    ],
  },
  {
    id: "sigma30", cat: "flush", sku: "115.883.KJ", name: "Sigma30", price: 2190, pop: 95, badge: null,
    finishes: [
      { ua: "Білий", en: "White", sw: "#f4f4f5" },
      { ua: "Хром глянець", en: "Gloss chrome", sw: "linear-gradient(135deg,#e8ebee,#a9b0b8 55%,#d5d9dd)" },
      { ua: "Чорний", en: "Black", sw: "#2b2b2d" },
    ],
    line: { ua: "Класична подвійна клавіша", en: "Classic dual-flush plate" },
    desc: { ua: "Найпопулярніша клавіша Geberit. Подвійний змив, легке чищення, широка сумісність.", en: "The most popular Geberit plate. Dual flush, easy cleaning, wide compatibility." },
    specs: [
      sp("material", { ua: "Пластик", en: "Plastic" }),
      sp("color", { ua: "Білий / хром", en: "White / chrome" }),
      sp("mount", { ua: "Прихований, до Duofix", en: "Concealed, for Duofix" }),
      sp("warranty", { ua: "5 років", en: "5 years" }),
    ],
  },
  {
    id: "omega20", cat: "flush", sku: "115.085.KK", name: "Omega20", price: 2690, pop: 80, badge: null,
    finishes: [
      { ua: "Хром мат", en: "Matt chrome", sw: "linear-gradient(135deg,#cfd3d7,#a3a8ad)" },
      { ua: "Чорний", en: "Black", sw: "#2b2b2d" },
      { ua: "Білий", en: "White", sw: "#f4f4f5" },
    ],
    line: { ua: "Клавіша для інсталяції Omega", en: "Plate for Omega installation" },
    desc: { ua: "Компактна клавіша Omega20 для монтажу зверху або спереду. Мінімалістичний дизайн.", en: "Compact Omega20 plate for top or front actuation. Minimalist design." },
    specs: [
      sp("material", { ua: "Пластик / метал", en: "Plastic / metal" }),
      sp("color", { ua: "Хром мат", en: "Matt chrome" }),
      sp("mount", { ua: "До Omega, 12 см", en: "For Omega, 12 cm" }),
      sp("warranty", { ua: "5 років", en: "5 years" }),
    ],
  },
  {
    id: "duofix112", cat: "frames", sku: "111.003.00", name: "Duofix", price: 4290, pop: 99, badge: "sale",
    line: { ua: "Інсталяція для унітазу, 112 см", en: "Frame for WC, 112 cm" },
    desc: { ua: "Geberit Duofix — універсальна інсталяція для підвісного унітазу з бачком Sigma 12 см. Оновлена конструкція 2025.", en: "Geberit Duofix — universal frame for wall-hung WC with a 12 cm Sigma cistern. Updated 2025 design." },
    specs: [
      sp("material", { ua: "Сталь, порошкове покриття", en: "Powder-coated steel" }),
      sp("size", { ua: "112 × 50 см", en: "112 × 50 cm" }),
      sp("mount", { ua: "До стіни / у нішу", en: "Wall / niche" }),
      sp("warranty", { ua: "10 років", en: "10 years" }),
    ],
  },
  {
    id: "duofixbasic", cat: "frames", sku: "458.103.00", name: "Duofix Basic", price: 2990, pop: 88, badge: null,
    line: { ua: "Базова інсталяція, 112 см", en: "Basic frame, 112 cm" },
    desc: { ua: "Geberit Duofix Basic — надійна економічна інсталяція для стандартного монтажу підвісного унітазу.", en: "Geberit Duofix Basic — a reliable, economical frame for standard wall-hung WC installation." },
    specs: [
      sp("material", { ua: "Сталь", en: "Steel" }),
      sp("size", { ua: "112 × 50 см", en: "112 × 50 cm" }),
      sp("mount", { ua: "До стіни", en: "Wall" }),
      sp("warranty", { ua: "10 років", en: "10 years" }),
    ],
  },
  {
    id: "duofixbidet", cat: "frames", sku: "111.520.00", name: "Duofix Bidet", price: 4990, pop: 62, badge: null,
    line: { ua: "Інсталяція для біде", en: "Frame for bidet" },
    desc: { ua: "Монтажний елемент Geberit Duofix для підвісного біде з регулюванням по висоті.", en: "Geberit Duofix mounting element for a wall-hung bidet with height adjustment." },
    specs: [
      sp("material", { ua: "Сталь", en: "Steel" }),
      sp("size", { ua: "112 × 50 см", en: "112 × 50 cm" }),
      sp("mount", { ua: "До стіни", en: "Wall" }),
      sp("warranty", { ua: "10 років", en: "10 years" }),
    ],
  },
  {
    id: "aqualba", cat: "wc", sku: "146.140.11", name: "AquaClean Alba", price: 38900, pop: 96, badge: "new",
    line: { ua: "Унітаз-біде для початківців", en: "Shower toilet for beginners" },
    desc: { ua: "Geberit AquaClean Alba — доступний унітаз-біде з функцією душу, регулюванням та дистанційним керуванням.", en: "Geberit AquaClean Alba — an affordable shower toilet with a spray function, adjustment and remote control." },
    specs: [
      sp("material", { ua: "Кераміка KeraTect", en: "KeraTect ceramic" }),
      sp("color", { ua: "Білий", en: "White" }),
      sp("mount", { ua: "Підвісний", en: "Wall-hung" }),
      sp("warranty", { ua: "Довічна на кераміку", en: "Lifetime on ceramic" }),
    ],
  },
  {
    id: "aqmera", cat: "wc", sku: "146.212.11", name: "AquaClean Mera", price: 115000, pop: 70, badge: null,
    line: { ua: "Унітаз-біде преміум-класу", en: "Premium shower toilet" },
    desc: { ua: "Geberit AquaClean Mera Comfort — душ WhirlSpray, фен, підігрів сидіння, підсвітка орієнтації та автоматика.", en: "Geberit AquaClean Mera Comfort — WhirlSpray, dryer, heated seat, orientation light and full automation." },
    specs: [
      sp("material", { ua: "Кераміка KeraTect", en: "KeraTect ceramic" }),
      sp("color", { ua: "Білий / хром", en: "White / chrome" }),
      sp("mount", { ua: "Підвісний", en: "Wall-hung" }),
      sp("warranty", { ua: "Довічна на кераміку", en: "Lifetime on ceramic" }),
    ],
  },
  {
    id: "icon-wc", cat: "wc", sku: "204.000.00", name: "iCon WC", price: 8490, pop: 90, badge: null,
    line: { ua: "Підвісний унітаз Rimfree", en: "Wall-hung Rimfree WC" },
    desc: { ua: "Geberit iCon — підвісний унітаз без обідка (Rimfree) для гігієнічного та легкого чищення.", en: "Geberit iCon — a rimless (Rimfree) wall-hung WC for hygienic, easy cleaning." },
    specs: [
      sp("material", { ua: "Кераміка", en: "Ceramic" }),
      sp("color", { ua: "Білий", en: "White" }),
      sp("mount", { ua: "Підвісний, Rimfree", en: "Wall-hung, Rimfree" }),
      sp("warranty", { ua: "Довічна на кераміку", en: "Lifetime on ceramic" }),
    ],
  },
  {
    id: "icon-basin", cat: "basin", sku: "124.060.00", name: "iCon 60", price: 7200, pop: 85, badge: null,
    line: { ua: "Умивальник 60 см", en: "Washbasin 60 cm" },
    desc: { ua: "Geberit iCon — умивальник 60 см із тонкими краями та місцем під змішувач. Легко комбінувати з меблями.", en: "Geberit iCon — a 60 cm washbasin with thin edges and a tap ledge. Easy to pair with furniture." },
    specs: [
      sp("material", { ua: "Кераміка", en: "Ceramic" }),
      sp("size", { ua: "60 × 48 см", en: "60 × 48 cm" }),
      sp("color", { ua: "Білий", en: "White" }),
      sp("warranty", { ua: "Довічна на кераміку", en: "Lifetime on ceramic" }),
    ],
  },
  {
    id: "variform", cat: "basin", sku: "500.771.01", name: "VariForm", price: 9800, pop: 68, badge: null,
    line: { ua: "Накладна раковина, овал", en: "Countertop basin, oval" },
    desc: { ua: "Geberit VariForm — накладна раковина овальної форми для встановлення на стільницю.", en: "Geberit VariForm — an oval countertop basin for mounting on a worktop." },
    specs: [
      sp("material", { ua: "Кераміка", en: "Ceramic" }),
      sp("size", { ua: "55 × 40 см", en: "55 × 40 cm" }),
      sp("color", { ua: "Білий", en: "White" }),
      sp("warranty", { ua: "Довічна на кераміку", en: "Lifetime on ceramic" }),
    ],
  },
  {
    id: "brenta", cat: "basin", sku: "116.153.21", name: "Brenta", price: 12400, pop: 74, badge: null,
    line: { ua: "Змішувач для умивальника", en: "Washbasin tap" },
    desc: { ua: "Geberit Brenta — безконтактний змішувач з інфрачервоним сенсором для громадських та домашніх ванних.", en: "Geberit Brenta — a touchless tap with an infrared sensor for public and home bathrooms." },
    specs: [
      sp("material", { ua: "Латунь, хром", en: "Brass, chrome" }),
      sp("color", { ua: "Хром", en: "Chrome" }),
      sp("mount", { ua: "На умивальник", en: "Deck-mounted" }),
      sp("warranty", { ua: "5 років", en: "5 years" }),
    ],
  },
  {
    id: "cleanline", cat: "shower", sku: "154.440.00", name: "CleanLine60", price: 14900, pop: 82, badge: "new",
    finishes: [
      { ua: "Метал шліфований", en: "Brushed metal", sw: "linear-gradient(135deg,#d2d5d8,#b6babe 50%,#cbced1)" },
      { ua: "Полірований", en: "Polished", sw: "linear-gradient(135deg,#eef0f2,#c2c6ca)" },
    ],
    line: { ua: "Душовий канал, 30–90 см", en: "Shower channel, 30–90 cm" },
    desc: { ua: "Geberit CleanLine60 — душовий канал під плитку з регульованою довжиною та легким доступом для чищення.", en: "Geberit CleanLine60 — a tileable shower channel with adjustable length and easy cleaning access." },
    specs: [
      sp("material", { ua: "Нержавіюча сталь", en: "Stainless steel" }),
      sp("size", { ua: "30–90 см", en: "30–90 cm" }),
      sp("color", { ua: "Метал шліфований", en: "Brushed metal" }),
      sp("warranty", { ua: "5 років", en: "5 years" }),
    ],
  },
  {
    id: "setaplano", cat: "shower", sku: "154.281.11", name: "Setaplano", price: 21500, pop: 58, badge: null,
    line: { ua: "Душова поверхня", en: "Shower surface" },
    desc: { ua: "Geberit Setaplano — тонка душова поверхня врівень з підлогою, приємна на дотик, антиковзка.", en: "Geberit Setaplano — a thin, floor-level shower surface, pleasant to the touch and anti-slip." },
    specs: [
      sp("material", { ua: "Мінеральний матеріал", en: "Mineral material" }),
      sp("size", { ua: "90 × 90 см", en: "90 × 90 cm" }),
      sp("color", { ua: "Білий альпін", en: "Alpine white" }),
      sp("warranty", { ua: "5 років", en: "5 years" }),
    ],
  },
  {
    id: "mepla", cat: "piping", sku: "602.130.00", name: "Mepla", price: 480, pop: 76, badge: null, unit: "perM",
    line: { ua: "Труба водопостачання, 20 мм", en: "Supply pipe, 20 mm" },
    desc: { ua: "Geberit Mepla — металопластикова труба для систем водопостачання. Надійне з’єднання, довговічність.", en: "Geberit Mepla — a multilayer pipe for supply systems. Reliable joints and long service life." },
    specs: [
      sp("material", { ua: "PE-Xb / алюміній", en: "PE-Xb / aluminium" }),
      sp("size", { ua: "Ø 20 мм", en: "Ø 20 mm" }),
      sp("color", { ua: "Сірий", en: "Grey" }),
      sp("warranty", { ua: "10 років", en: "10 years" }),
    ],
  },
  {
    id: "silent", cat: "piping", sku: "307.000.14", name: "Silent-db20", price: 690, pop: 64, badge: null, unit: "perM",
    line: { ua: "Система водовідведення", en: "Drainage system" },
    desc: { ua: "Geberit Silent-db20 — безшумна система каналізації для комфортної акустики у квартирі та будинку.", en: "Geberit Silent-db20 — a low-noise drainage system for comfortable acoustics in flats and houses." },
    specs: [
      sp("material", { ua: "Мінерально-посилений PE", en: "Mineral-reinforced PE" }),
      sp("size", { ua: "Ø 110 мм", en: "Ø 110 mm" }),
      sp("color", { ua: "Чорний", en: "Black" }),
      sp("warranty", { ua: "10 років", en: "10 years" }),
    ],
  },
];

const BUNDLES = [
  { id: "bwc", ua: "Комплект для унітазу", en: "Complete WC set", descUa: "Все для підвісного унітазу: інсталяція, клавіша та кераміка Rimfree.", descEn: "Everything for a wall-hung WC: frame, flush plate and Rimfree ceramic.", items: ["duofix112", "sigma30", "icon-wc"], price: 12990 },
  { id: "bshower", ua: "Душовий комплект", en: "Shower set", descUa: "Душова поверхня врівень з підлогою та прихований душовий канал.", descEn: "A floor-level shower surface with a concealed drainage channel.", items: ["cleanline", "setaplano"], price: 32900 },
  { id: "bpremium", ua: "Комплект преміум", en: "Premium set", descUa: "Інсталяція, дизайнерська клавіша Sigma50 та унітаз-біде AquaClean.", descEn: "Frame, designer Sigma50 plate and an AquaClean shower toilet.", items: ["duofix112", "sigma50", "aqualba"], price: 44900 },
];

const STORES = [
  { cityUa: "Київ", cityEn: "Kyiv", name: "Geberit Showroom", addr: "вул. Велика Васильківська, 100", phone: "+380 44 390 6060" },
  { cityUa: "Львів", cityEn: "Lviv", name: "Салон сантехніки «Аква»", addr: "просп. Свободи, 12", phone: "+380 32 245 1122" },
  { cityUa: "Одеса", cityEn: "Odesa", name: "ТЦ «Домашній»", addr: "вул. Грецька, 45", phone: "+380 48 700 3030" },
  { cityUa: "Харків", cityEn: "Kharkiv", name: "Салон «Ванна кімната»", addr: "просп. Науки, 9", phone: "+380 57 760 4040" },
  { cityUa: "Дніпро", cityEn: "Dnipro", name: "Geberit Point", addr: "вул. Робоча, 23", phone: "+380 56 790 5050" },
  { cityUa: "Івано-Франківськ", cityEn: "Ivano-Frankivsk", name: "«СанТех Центр»", addr: "вул. Галицька, 7", phone: "+380 34 250 6060" },
];

const OUT_OF_STOCK = ["aqmera", "omega20", "brenta"];
const PREORDER = ["duofixbidet", "setaplano"];
const LOW_STOCK: Record<string, number> = { variform: 2, silent: 4 };
const SALE: Record<string, number> = { duofix112: 0.15, sigma30: 0.2, mepla: 0.1 };
const PROMOS: Record<string, number> = { GEBERIT10: 0.1, WATER15: 0.15, DUOFIX20: 0.2 };
const WARRANTY_IDS = ["aqualba", "aqmera", "icon-wc", "icon-basin", "variform"];

const REVIEWS: Record<string, Array<{ a: string; r: number; ua: string; en: string }>> = {
  sigma50: [
    { a: "Олег М.", r: 5, ua: "Виглядає дорого, накладки міняються за хвилину. Дуже задоволений.", en: "Looks premium and the covers swap in a minute. Very happy." },
    { a: "Ірина", r: 4, ua: "Гарна клавіша, але встановлення краще довірити майстру.", en: "Great plate, but best to let a pro install it." },
  ],
  sigma30: [
    { a: "Andriy", r: 5, ua: "Класика, підійшла до старої інсталяції без проблем.", en: "A classic — fit my old frame with no issues." },
    { a: "Марина К.", r: 5, ua: "Ціна-якість ідеальні. Рекомендую.", en: "Perfect value. Recommend." },
    { a: "Дмитро", r: 4, ua: "Все добре, хотілося б матовий варіант дешевше.", en: "All good, wish the matte option were cheaper." },
  ],
  duofix112: [
    { a: "Сергій П.", r: 5, ua: "Міцна рама, монтаж зрозумілий. Тримає ідеально.", en: "Sturdy frame, clear install. Holds perfectly." },
    { a: "Vitalii", r: 5, ua: "Взяв на акції — супер ціна за оригінал Geberit.", en: "Bought on sale — great price for genuine Geberit." },
  ],
  aqualba: [
    { a: "Наталя", r: 5, ua: "Функція душу працює тихо, пульт зручний. Варте своїх грошей.", en: "The spray is quiet and the remote is handy. Worth it." },
    { a: "Ihor", r: 4, ua: "Добрий бюджетний унітаз-біде, але фена немає.", en: "Good budget shower toilet, but no dryer." },
  ],
  cleanline: [
    { a: "Роман", r: 5, ua: "Легко чистити, виглядає стильно врівень з плиткою.", en: "Easy to clean and looks sleek flush with the tiles." },
  ],
  "icon-wc": [
    { a: "Оксана", r: 5, ua: "Rimfree — реально легше мити. Дуже рада покупці.", en: "Rimfree really is easier to clean. Very glad." },
    { a: "Taras", r: 4, ua: "Якісна кераміка, доставили швидко.", en: "Quality ceramic, delivered fast." },
  ],
};

async function main() {
  for (const [i, c] of CATS.entries()) {
    // The seeded ids double as icon keys (flush, frames, wc, …).
    await prisma.category.upsert({
      where: { id: c.id },
      update: { nameUa: c.ua, nameEn: c.en, icon: c.id, order: i },
      create: { id: c.id, nameUa: c.ua, nameEn: c.en, icon: c.id, order: i },
    });
  }

  for (const p of PRODUCTS) {
    // Derive an on-hand quantity that reproduces the prototype's stock states:
    // out-of-stock → 0, low-stock → its small count, pre-order → 0 + flag, else healthy.
    const preorder = PREORDER.includes(p.id);
    const stockQty = OUT_OF_STOCK.includes(p.id) || preorder ? 0 : (LOW_STOCK[p.id] ?? 25);

    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: {
        id: p.id,
        categoryId: p.cat,
        sku: p.sku,
        nameUa: p.name,
        nameEn: p.name,
        lineUa: p.line.ua,
        lineEn: p.line.en,
        descUa: p.desc.ua,
        descEn: p.desc.en,
        price: p.price,
        saleRate: SALE[p.id] ?? null,
        popularity: p.pop,
        badge: p.badge,
        unit: p.unit ?? null,
        stockQty,
        preorder,
        warrantyEligible: WARRANTY_IDS.includes(p.id),
        specs: {
          create: p.specs.map((s, idx) => ({ key: s.k, valueUa: s.v.ua, valueEn: s.v.en, order: idx })),
        },
        finishes: {
          create: (p.finishes ?? []).map((f, idx) => ({ labelUa: f.ua, labelEn: f.en, swatch: f.sw, order: idx })),
        },
        reviews: {
          create: (REVIEWS[p.id] ?? []).map((r) => ({ author: r.a, rating: r.r, textUa: r.ua, textEn: r.en })),
        },
      },
    });
  }

  for (const [i, b] of BUNDLES.entries()) {
    await prisma.bundle.upsert({
      where: { id: b.id },
      update: {},
      create: {
        id: b.id,
        nameUa: b.ua,
        nameEn: b.en,
        descUa: b.descUa,
        descEn: b.descEn,
        price: b.price,
        order: i,
        items: { create: b.items.map((pid, idx) => ({ productId: pid, order: idx })) },
      },
    });
  }

  if ((await prisma.store.count()) === 0) {
    await prisma.store.createMany({
      data: STORES.map((s) => ({
        cityUa: s.cityUa,
        cityEn: s.cityEn,
        name: s.name,
        addr: s.addr,
        phone: s.phone,
      })),
    });
  }

  for (const [code, rate] of Object.entries(PROMOS)) {
    await prisma.promoCode.upsert({
      where: { code },
      update: { rate },
      create: { code, rate },
    });
  }

  // Bootstrap the initial OWNER admin account from env (defaults documented in .env.example).
  if ((await prisma.adminUser.count()) === 0) {
    const username = process.env.ADMIN_USERNAME || "admin";
    const password = process.env.ADMIN_PASSWORD || "geberit-admin";
    await prisma.adminUser.create({
      data: { username, passwordHash: hashPassword(password), role: "OWNER" },
    });
    console.log(`Seeded owner admin "${username}".`);
  }

  console.log("Seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
