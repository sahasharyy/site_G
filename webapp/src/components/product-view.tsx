/**
 * Product page presentation — server components (C2).
 *
 * The gallery is markup, not a widget: images and links, so the page is
 * complete when it arrives. A client component would buy a lightbox and cost
 * the guarantee that the page works with nothing running.
 */

import Link from "next/link";
import type { Availability, ProductPageData } from "@/lib/product-page";
import { dictionary, localePath, INTL_LOCALE, type Locale } from "@/lib/locale";
import { addToCartAction } from "@/lib/cart/actions";

/**
 * Attribute labels. The values themselves come from the controlled dictionaries
 * and are Ukrainian in the feed; translating those is editorial work (Ф4), so
 * only the row labels are localised here rather than pretending otherwise.
 */
const ATTR_LABELS: Record<Locale, Record<string, string>> = {
  uk: {
    color: "Колір", material: "Матеріал", mounting_type: "Тип монтажу", actuation_type: "Привід",
    width: "Ширина", height: "Висота", depth: "Глибина", flush_volume: "Об'єм змиву", weight: "Вага",
  },
  en: {
    color: "Colour", material: "Material", mounting_type: "Mounting", actuation_type: "Actuation",
    width: "Width", height: "Height", depth: "Depth", flush_volume: "Flush volume", weight: "Weight",
  },
  ru: {
    color: "Цвет", material: "Материал", mounting_type: "Тип монтажа", actuation_type: "Привод",
    width: "Ширина", height: "Высота", depth: "Глубина", flush_volume: "Объём смыва", weight: "Вес",
  },
};

const UNIT_LABELS: Record<string, string> = {
  PIECE: "шт",
  SET: "компл",
  METRE: "м",
  PACK: "упак",
};

const DOC_LABELS: Record<Locale, Record<string, string>> = {
  uk: { MANUAL: "Інструкція", DATASHEET: "Технічний паспорт" },
  en: { MANUAL: "Manual", DATASHEET: "Datasheet" },
  ru: { MANUAL: "Инструкция", DATASHEET: "Технический паспорт" },
};

const money = (n: number, locale: Locale) =>
  new Intl.NumberFormat(INTL_LOCALE[locale], { maximumFractionDigits: 0 }).format(Math.round(n));
const day = (d: Date, locale: Locale) =>
  new Intl.DateTimeFormat(INTL_LOCALE[locale], { day: "numeric", month: "long" }).format(d);

const label = {
  font: "600 11px/1 var(--font-heading)",
  letterSpacing: ".1em",
  textTransform: "uppercase" as const,
  color: "color-mix(in srgb,var(--color-text) 50%,transparent)",
};

function Corners() {
  return (
    <>
      <i className="corner" />
      <i className="corner" />
      <i className="corner" />
      <i className="corner" />
    </>
  );
}

export function AvailabilityBadge({
  availability,
  locale,
}: {
  availability: Availability;
  locale: Locale;
}) {
  const t = dictionary(locale);
  const [text, colour] =
    availability.kind === "in_stock"
      ? [`${t.inStock} — ${availability.qty}`, "var(--color-accent)"]
      : availability.kind === "in_transit"
        ? [
            `${t.inTransit} — ${availability.qty}${availability.eta ? `, ${t.onOrderBy} ${day(availability.eta, locale)}` : ""}`,
            "#c07a2b",
          ]
        : [
            availability.eta ? `${t.onOrder}, ${t.onOrderBy} ${day(availability.eta, locale)}` : t.onOrder,
            "color-mix(in srgb,var(--color-text) 45%,transparent)",
          ];

  return <span style={{ fontSize: 13, color: colour, fontWeight: 500 }}>{text}</span>;
}

/**
 * The banner a customer who followed an old link needs to see.
 *
 * The page answers 200, not 404: the visitor and the accumulated link are both
 * worth keeping, and what they need is the successor, not an error.
 */
export function LifecycleNotice({ product, locale }: { product: ProductPageData; locale: Locale }) {
  const t = dictionary(locale);
  if (product.lifecycle === "ACTIVE") return null;

  return (
    <div className="blueprint" style={{ padding: "14px 16px", marginBottom: 20, fontSize: 14 }}>
      <Corners />
      {product.lifecycle === "REPLACED" && product.successor ? (
        <>
          {t.discontinued} {t.replacedBy} —{" "}
          <Link
            href={localePath(locale, `product/${product.successor.slug}`)}
            style={{ color: "var(--color-accent)", fontWeight: 600 }}
          >
            {product.successor.nameUk} ({product.successor.article})
          </Link>
          .
        </>
      ) : (
        <>{t.discontinued}</>
      )}
    </div>
  );
}

function AttrTable({ rows, locale }: { rows: { key: string; value: string; unit: string | null }[]; locale: Locale }) {
  if (rows.length === 0) return null;
  return (
    <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
      <tbody>
        {rows.map((a, i) => (
          <tr key={`${a.key}-${a.value}-${i}`} style={{ borderTop: "1px solid var(--color-divider)" }}>
            <th
              scope="row"
              style={{
                textAlign: "left",
                fontWeight: 400,
                padding: "9px 12px 9px 0",
                color: "color-mix(in srgb,var(--color-text) 60%,transparent)",
                width: "45%",
              }}
            >
              {ATTR_LABELS[locale][a.key] ?? a.key.replace(/_/g, " ")}
            </th>
            <td style={{ padding: "9px 0" }}>
              {a.value.replace(/_/g, " ")}
              {a.unit ? ` ${a.unit}` : ""}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}


/**
 * Add to cart.
 *
 * A `<form>` rather than an onClick handler: CLAUDE.md allows a cart button to
 * be a client component, but it does not need to be one, and a form keeps the
 * product page free of JavaScript entirely. `next` carries the customer back to
 * this page instead of dropping them in the cart, so adding two things in a row
 * does not mean navigating back twice.
 */
function AddToCart({ article, locale }: { article: string; locale: Locale }) {
  const t = dictionary(locale);
  return (
    <form action={addToCartAction} style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
      <input type="hidden" name="article" value={article} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={localePath(locale, "cart")} />
      <label style={{ fontSize: 12 }}>
        <span style={{ display: "block", marginBottom: 4 }}>{t.quantity}</span>
        <input
          type="number"
          name="qty"
          min={1}
          max={999}
          defaultValue={1}
          aria-label={t.quantity}
          style={{ width: 74, padding: "8px 9px", border: "1px solid var(--color-divider)" }}
        />
      </label>
      <button type="submit" className="btn" style={{ padding: "9px 20px", fontSize: 15 }}>
        {t.addToCart}
      </button>
    </form>
  );
}

export function ProductView({ product, locale }: { product: ProductPageData; locale: Locale }) {
  const p = product;
  const t = dictionary(locale);
  return (
    <>
      <LifecycleNotice product={p} locale={locale} />

      <div style={{ display: "flex", gap: 36, alignItems: "flex-start", flexWrap: "wrap" }}>
        {/* Gallery */}
        <div style={{ flex: "1 1 380px", minWidth: 300, display: "flex", flexDirection: "column", gap: 10 }}>
          {p.photos.length > 0 ? (
            <>
              {/* A plain <img>, still deliberately. next/image would want its
                  own loader and a remotePatterns entry per supplier host, and
                  would re-optimise files this project already generates as WebP
                  at fixed widths — a second optimiser over the first. srcSet is
                  emitted only when those derivatives exist; until the mirror
                  has run, this is the manufacturer's own URL and no srcset. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.photos[0].src}
                {...(p.photos[0].srcSet ? { srcSet: p.photos[0].srcSet } : {})}
                sizes="(max-width: 760px) 100vw, 380px"
                alt={p.nameUk}
                width={p.photos[0].width ?? 760}
                height={p.photos[0].height ?? 570}
                style={{ width: "100%", height: "auto", border: "1px solid var(--color-divider)" }}
              />
              {p.photos.length > 1 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {p.photos.slice(1).map((m) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={m.src}
                      src={m.src}
                      {...(m.srcSet ? { srcSet: m.srcSet } : {})}
                      sizes="110px"
                      alt={`${p.nameUk} — ${m.type === "SCHEME" ? "схема" : "фото"}`}
                      width={110}
                      height={82}
                      loading="lazy"
                      style={{ width: 110, height: "auto", border: "1px solid var(--color-divider)" }}
                    />
                  ))}
                </div>
              )}
            </>
          ) : (
            <div
              className="blueprint"
              style={{ aspectRatio: "4 / 3", display: "grid", placeItems: "center", color: "color-mix(in srgb,var(--color-text) 40%,transparent)" }}
            >
              <Corners />
              {t.photoPending}
            </div>
          )}
        </div>

        {/* Facts */}
        <div style={{ flex: "1 1 380px", minWidth: 300, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <span style={{ ...label, color: "var(--color-accent)" }}>{t.article}</span>
            <div style={{ font: "600 22px/1.1 var(--font-heading)", letterSpacing: ".04em", marginTop: 4 }}>
              {p.article}
            </div>
          </div>

          <AvailabilityBadge availability={p.availability} locale={locale} />

          <div className="blueprint" style={{ padding: "16px 18px" }}>
            <Corners />
            <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
              <span style={{ font: "600 28px/1 var(--font-heading)" }}>
                {money(Number(p.price.uah), locale)} ₴
              </span>
              <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                / {UNIT_LABELS[p.unit] ?? p.unit}
              </span>
            </div>
            <div style={{ fontSize: 12, marginTop: 6, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
              {p.price.eur} € · {t.vatIncluded} ({p.price.vatEur} €)
            </div>
            <div style={{ fontSize: 12, marginTop: 8 }}>
              {t.indicativePrice}
            </div>
          </div>

          <AddToCart article={p.article} locale={locale} />

          {p.description && <p style={{ fontSize: 14, lineHeight: 1.6 }}>{p.description}</p>}

          {(p.specs.length > 0 || p.dimensions.length > 0) && (
            <div>
              <span style={label}>{t.specs}</span>
              <AttrTable rows={[...p.specs, ...p.dimensions]} locale={locale} />
            </div>
          )}

          {p.documents.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={label}>{t.documents}</span>
              {p.documents.map((d) => (
                <a key={d.url} href={d.url} style={{ fontSize: 13, color: "var(--color-accent)" }}>
                  {DOC_LABELS[locale][d.type] ?? d.type}
                </a>
              ))}
            </div>
          )}

          {p.compatibleWith.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={label}>{t.compatible}</span>
              {p.compatibleWith.map((c) => (
                <Link key={c.article} href={localePath(locale, `product/${c.slug}`)} style={{ fontSize: 13, textDecoration: "none" }}>
                  {c.nameUk} <span style={{ color: "var(--color-accent)" }}>{c.article}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
