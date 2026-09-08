/**
 * Product page presentation — server components (C2).
 *
 * The gallery is markup, not a widget: images and links, so the page is
 * complete when it arrives. A client component would buy a lightbox and cost
 * the guarantee that the page works with nothing running.
 */

import Link from "next/link";
import type { Availability, ProductPageData } from "@/lib/product-page";

const ATTR_LABELS: Record<string, string> = {
  color: "Колір",
  material: "Матеріал",
  mounting_type: "Тип монтажу",
  actuation_type: "Привід",
  width: "Ширина",
  height: "Висота",
  depth: "Глибина",
  flush_volume: "Об'єм змиву",
  weight: "Вага",
};

const UNIT_LABELS: Record<string, string> = {
  PIECE: "шт",
  SET: "компл",
  METRE: "м",
  PACK: "упак",
};

const DOC_LABELS: Record<string, string> = { MANUAL: "Інструкція", DATASHEET: "Технічний паспорт" };

const money = (n: number) => new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 0 }).format(Math.round(n));
const day = (d: Date) => new Intl.DateTimeFormat("uk-UA", { day: "numeric", month: "long" }).format(d);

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

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  const [text, colour] =
    availability.kind === "in_stock"
      ? [`В наявності — ${availability.qty} шт`, "var(--color-accent)"]
      : availability.kind === "in_transit"
        ? [
            `В дорозі — ${availability.qty} шт${availability.eta ? `, очікується ${day(availability.eta)}` : ""}`,
            "#c07a2b",
          ]
        : [
            availability.eta ? `Під замовлення, очікується ${day(availability.eta)}` : "Під замовлення",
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
export function LifecycleNotice({ product }: { product: ProductPageData }) {
  if (product.lifecycle === "ACTIVE") return null;

  return (
    <div className="blueprint" style={{ padding: "14px 16px", marginBottom: 20, fontSize: 14 }}>
      <Corners />
      {product.lifecycle === "REPLACED" && product.successor ? (
        <>
          Цю позицію знято з виробництва. Актуальна заміна —{" "}
          <Link href={`/product/${product.successor.slug}`} style={{ color: "var(--color-accent)", fontWeight: 600 }}>
            {product.successor.nameUk} ({product.successor.article})
          </Link>
          .
        </>
      ) : (
        <>Цю позицію знято з виробництва.</>
      )}
    </div>
  );
}

function AttrTable({ rows }: { rows: { key: string; value: string; unit: string | null }[] }) {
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
              {ATTR_LABELS[a.key] ?? a.key.replace(/_/g, " ")}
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

export function ProductView({ product }: { product: ProductPageData }) {
  const p = product;
  return (
    <>
      <LifecycleNotice product={p} />

      <div style={{ display: "flex", gap: 36, alignItems: "flex-start", flexWrap: "wrap" }}>
        {/* Gallery */}
        <div style={{ flex: "1 1 380px", minWidth: 300, display: "flex", flexDirection: "column", gap: 10 }}>
          {p.photos.length > 0 ? (
            <>
              {/* Plain <img> on purpose. next/image wants remotePatterns for
                  every host and its own loader; media is still pointed at the
                  supplier's URLs, and moving it to object storage with WebP and
                  responsive sizes is E1. Optimising against a placeholder CDN
                  now would be configuration we would have to undo. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={p.photos[0].url}
                alt={p.nameUk}
                width={760}
                height={570}
                style={{ width: "100%", height: "auto", border: "1px solid var(--color-divider)" }}
              />
              {p.photos.length > 1 && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {p.photos.slice(1).map((m) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={m.url}
                      src={m.url}
                      alt={`${p.nameUk} — ${m.type === "SCHEME" ? "схема" : "фото"}`}
                      width={110}
                      height={82}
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
              Фото готується
            </div>
          )}
        </div>

        {/* Facts */}
        <div style={{ flex: "1 1 380px", minWidth: 300, display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <span style={{ ...label, color: "var(--color-accent)" }}>Артикул</span>
            <div style={{ font: "600 22px/1.1 var(--font-heading)", letterSpacing: ".04em", marginTop: 4 }}>
              {p.article}
            </div>
          </div>

          <AvailabilityBadge availability={p.availability} />

          <div className="blueprint" style={{ padding: "16px 18px" }}>
            <Corners />
            <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
              <span style={{ font: "600 28px/1 var(--font-heading)" }}>
                {money(Number(p.price.uah))} ₴
              </span>
              <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                / {UNIT_LABELS[p.unit] ?? p.unit}
              </span>
            </div>
            <div style={{ fontSize: 12, marginTop: 6, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
              {p.price.eur} € · у тому числі ПДВ 20 % ({p.price.vatEur} €)
            </div>
            <div style={{ fontSize: 12, marginTop: 8 }}>
              Ціна орієнтовна і фіксується в момент виставлення рахунку.
            </div>
          </div>

          {p.description && <p style={{ fontSize: 14, lineHeight: 1.6 }}>{p.description}</p>}

          {(p.specs.length > 0 || p.dimensions.length > 0) && (
            <div>
              <span style={label}>Характеристики</span>
              <AttrTable rows={[...p.specs, ...p.dimensions]} />
            </div>
          )}

          {p.documents.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={label}>Документи</span>
              {p.documents.map((d) => (
                <a key={d.url} href={d.url} style={{ fontSize: 13, color: "var(--color-accent)" }}>
                  {DOC_LABELS[d.type] ?? d.type}
                </a>
              ))}
            </div>
          )}

          {p.compatibleWith.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={label}>Сумісні позиції</span>
              {p.compatibleWith.map((c) => (
                <Link key={c.article} href={`/product/${c.slug}`} style={{ fontSize: 13, textDecoration: "none" }}>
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
