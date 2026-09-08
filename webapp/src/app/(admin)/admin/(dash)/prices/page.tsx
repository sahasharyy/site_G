import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { listActiveOverrides } from "@/lib/import";
import { clearOverrideAction } from "@/lib/admin/actions";
import { isOwner } from "@/lib/admin-guard";
import {
  PageTitle,
  Panel,
  Notice,
  Empty,
  tableStyle,
  thStyle,
  tdStyle,
  monoStyle,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/**
 * Active price overrides (contract §8a).
 *
 * Its own screen because an override outranks the catalogue price and survives
 * a full import — so it is the one thing that can quietly keep a position at a
 * price the accounting system no longer thinks it has. A list nobody looks at
 * is how that becomes permanent.
 *
 * **Open-ended overrides are called out separately.** One with no `validUntil`
 * never lapses on its own; it is the kind that gets set for a promotion in
 * March and is still applying in November. They are shown first and marked,
 * because "which of these did we mean to be forever?" is the question this page
 * exists to answer.
 */
export default async function PricesPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.searchParams;
  const owner = await isOwner();

  const [overrides, rate] = await Promise.all([
    listActiveOverrides(prisma),
    getEurRate(prisma).catch(() => null),
  ]);

  const openEnded = overrides.filter((o) => o.validUntil === null);
  const dated = overrides.filter((o) => o.validUntil !== null);

  const uah = (eur: unknown, override: string | null) => {
    const r = override ?? (rate ? rate.toString() : null);
    if (!r) return "—";
    return `${(Number(eur) * Number(r)).toLocaleString("uk-UA", { maximumFractionDigits: 0 })} ₴`;
  };

  const rows = (list: typeof overrides, openEndedGroup: boolean) =>
    list.map((o) => (
      <tr key={o.article}>
        <td style={{ ...tdStyle, ...monoStyle }}>{o.article}</td>
        <td style={tdStyle}>{o.product.nameUk}</td>
        <td style={{ ...tdStyle, ...monoStyle }}>{o.product.priceEur.toString()} €</td>
        <td style={{ ...tdStyle, ...monoStyle, fontWeight: 600 }}>
          {o.priceEur.toString()} €
          <div style={{ fontWeight: 400, fontSize: 12, opacity: 0.7 }}>
            {uah(o.priceEur, o.rateOverride ? o.rateOverride.toString() : null)}
          </div>
        </td>
        <td style={tdStyle}>
          {o.rateOverride ? (
            <span title="Власний курс для цієї позиції">{o.rateOverride.toString()}</span>
          ) : (
            <span style={{ opacity: 0.5 }}>загальний</span>
          )}
        </td>
        <td style={tdStyle}>
          {openEndedGroup ? (
            <strong style={{ color: "#8a6100" }}>безстроково</strong>
          ) : (
            o.validUntil?.toISOString().slice(0, 10)
          )}
        </td>
        {owner && (
          <td style={tdStyle}>
            <form action={clearOverrideAction}>
              <input type="hidden" name="article" value={o.article} />
              <button type="submit" className="btn-ghost" style={{ padding: "4px 9px", fontSize: 12 }}>
                Зняти
              </button>
            </form>
          </td>
        )}
      </tr>
    ));

  const header = (
    <tr>
      <th style={thStyle}>Артикул</th>
      <th style={thStyle}>Назва</th>
      <th style={thStyle}>Каталог</th>
      <th style={thStyle}>Перевизначення</th>
      <th style={thStyle}>Курс</th>
      <th style={thStyle}>Діє до</th>
      {owner && <th style={thStyle} />}
    </tr>
  );

  return (
    <div>
      <PageTitle hint="Перевизначення має пріоритет над ціною з каталогу і не скасовується повним імпортом. Термін дії перевіряється під час читання, тому прострочене перестає діяти саме тоді, коли настає дата — окремого прибирання не потрібно.">
        Перевизначення цін
      </PageTitle>

      {params.saved === "cleared" && <Notice kind="ok">Перевизначення знято.</Notice>}
      {!rate && <Notice kind="warn">Курс EUR не встановлено — гривневі суми не показані.</Notice>}

      {overrides.length === 0 ? (
        <Empty>
          Активних перевизначень немає. Вони завантажуються файлом <code>price_overrides</code> на
          сторінці «Імпорт» — з обов’язковим переглядом перед застосуванням.
        </Empty>
      ) : (
        <>
          {openEnded.length > 0 && (
            <Panel style={{ marginBottom: 18 }}>
              <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>
                Безстрокові — {openEnded.length}
              </h2>
              <p
                style={{
                  fontSize: 13,
                  margin: "0 0 12px",
                  color: "color-mix(in srgb,var(--color-text) 62%,transparent)",
                }}
              >
                Ці ціни не мають дати завершення і діятимуть, поки їх не знімуть вручну.
              </p>
              <div style={{ overflowX: "auto" }}>
                <table style={tableStyle}>
                  <thead>{header}</thead>
                  <tbody>{rows(openEnded, true)}</tbody>
                </table>
              </div>
            </Panel>
          )}

          {dated.length > 0 && (
            <Panel>
              <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>
                З датою завершення — {dated.length}
              </h2>
              <div style={{ overflowX: "auto" }}>
                <table style={tableStyle}>
                  <thead>{header}</thead>
                  <tbody>{rows(dated, false)}</tbody>
                </table>
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
