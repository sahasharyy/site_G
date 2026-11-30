import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getEurRate } from "@/lib/settings";
import { setRequestStatusAction, erasePersonalDataAction } from "@/lib/admin/actions";
import { accessLogFor, isExpired, recordAccess, RETENTION_DAYS } from "@/lib/admin/personal-data";
import { getAdminSession, isOwner } from "@/lib/admin-guard";
import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";
import {
  PageTitle,
  Panel,
  Notice,
  Label,
  StatusChip,
  tableStyle,
  thStyle,
  tdStyle,
  monoStyle,
  inputStyle,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const STATUSES = ["NEW", "IN_PROGRESS", "INVOICED", "CLOSED", "CANCELLED"] as const;

const SHIP_LABEL: Record<string, string> = {
  NP: "Нова Пошта",
  COURIER: "Кур'єр",
  PICKUP: "Самовивіз",
};

/**
 * One request, with everything a manager needs to raise the invoice in 1C.
 *
 * Prices are shown as they were **at the time of the request** — the snapshot
 * on each line — beside today's catalogue price where they differ. A manager
 * quoting from this page needs to know both: what the customer was shown, and
 * what the position costs now.
 */
export default async function RequestPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, params] = await Promise.all([props.params, props.searchParams]);

  const request = await prisma.orderRequest.findUnique({
    where: { id },
    include: {
      items: {
        include: { product: { select: { slug: true, priceEur: true, isPublished: true } } },
      },
    },
  });
  if (!request) notFound();

  // Past its retention window, a request is gone as far as the panel is
  // concerned — 404, not a page with the data still on it and a warning above.
  if (isExpired(request.createdAt)) notFound();

  // Written before the details render, so a page that was displayed is a page
  // that was recorded. Access is the reading of the data, not only changing it.
  const session = await getAdminSession();
  const actor = session
    ? ((
        await prisma.adminUser.findUnique({
          where: { id: session.uid },
          select: { username: true },
        })
      )?.username ?? `#${session.uid}`)
    : "unknown";

  if (!request.anonymizedAt) {
    await recordAccess(prisma, {
      requestId: request.id,
      requestNo: request.no,
      actor,
      action: "VIEW",
      ip: clientIp(await headers()),
    });
  }

  const [owner, journal] = await Promise.all([isOwner(), accessLogFor(prisma, request.id)]);

  const rate = await getEurRate(prisma).catch(() => null);
  const totalEur = request.items.reduce((s, i) => s + Number(i.priceEurSnap) * i.qty, 0);

  const field = (label: string, value: string | null) =>
    value ? (
      <div style={{ marginBottom: 10 }}>
        <Label>{label}</Label>
        <div style={{ fontSize: 14 }}>{value}</div>
      </div>
    ) : null;

  return (
    <div>
      <Link href="/admin/requests" style={{ fontSize: 13, color: "var(--color-accent)" }}>
        ← Усі заявки
      </Link>

      <div style={{ display: "flex", alignItems: "baseline", gap: 14, marginTop: 10 }}>
        <PageTitle>{request.no}</PageTitle>
        <StatusChip status={request.status} />
      </div>

      {params.saved === "status" && <Notice kind="ok">Статус змінено.</Notice>}
      {params.saved === "erased" && (
        <Notice kind="ok">Персональні дані видалено. Номер, дата, статус і позиції збережені.</Notice>
      )}
      {request.anonymizedAt && (
        <Notice kind="warn">
          Персональні дані цієї заявки видалено {request.anonymizedAt.toISOString().slice(0, 10)}.
          Лишились номер, дата, статус і позиції — записи про операцію, а не про людину.
        </Notice>
      )}

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
        <Panel style={{ flex: "1 1 320px", minWidth: 300 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 14px" }}>Клієнт</h2>
          {request.anonymizedAt && (
            <p style={{ fontSize: 14, opacity: 0.6, fontStyle: "italic" }}>Контактні дані видалено.</p>
          )}
          {field("Ім'я", request.name)}
          {field("Телефон", request.phone)}
          {field("E-mail", request.email)}
          {field("Компанія", request.company)}
          {field("ЄДРПОУ / ІПН", request.edrpou)}
          <div style={{ marginBottom: 10 }}>
            <Label>Доставка</Label>
            <div style={{ fontSize: 14 }}>
              {SHIP_LABEL[request.ship] ?? request.ship}
              {request.city && <div>{request.city}</div>}
              {request.branch && <div>{request.branch}</div>}
              {request.address && <div>{request.address}</div>}
            </div>
          </div>
          {field("Коментар", request.comment)}
          <div style={{ marginTop: 14 }}>
            <Label>Надійшла</Label>
            <div style={{ fontSize: 13, ...monoStyle }}>
              {request.createdAt.toISOString().slice(0, 16).replace("T", " ")}
            </div>
          </div>
        </Panel>

        <Panel style={{ flex: "1 1 240px", minWidth: 240 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>Статус</h2>
          <form action={setRequestStatusAction}>
            <input type="hidden" name="id" value={request.id} />
            <select name="status" defaultValue={request.status} style={inputStyle} aria-label="Статус заявки">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace("_", " ")}
                </option>
              ))}
            </select>
            <button type="submit" className="btn" style={{ padding: "8px 16px", marginTop: 12 }}>
              Змінити статус
            </button>
          </form>
        </Panel>
      </div>

      <Panel style={{ marginTop: 16 }}>
        <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>
          Позиції — {request.items.length}
        </h2>
        <div style={{ overflowX: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Артикул</th>
                <th style={thStyle}>Назва</th>
                <th style={thStyle}>К-сть</th>
                <th style={thStyle}>Ціна в заявці</th>
                <th style={thStyle}>Ціна зараз</th>
                <th style={thStyle}>Сума</th>
              </tr>
            </thead>
            <tbody>
              {request.items.map((item) => {
                const now = item.product ? Number(item.product.priceEur) : null;
                const then = Number(item.priceEurSnap);
                const changed = now !== null && Math.abs(now - then) > 0.005;
                return (
                  <tr key={item.id}>
                    <td style={{ ...tdStyle, ...monoStyle }}>{item.articleSnap}</td>
                    <td style={tdStyle}>
                      {item.product ? (
                        <Link
                          href={`/admin/catalog/${encodeURIComponent(item.articleSnap)}`}
                          style={{ color: "var(--color-accent)" }}
                        >
                          {item.nameSnap}
                        </Link>
                      ) : (
                        <>
                          {item.nameSnap}
                          <div style={{ fontSize: 12, color: "#b3261e" }}>позиції більше немає</div>
                        </>
                      )}
                    </td>
                    <td style={tdStyle}>{item.qty}</td>
                    <td style={{ ...tdStyle, ...monoStyle }}>{then.toFixed(2)} €</td>
                    <td style={{ ...tdStyle, ...monoStyle, color: changed ? "#8a6100" : undefined }}>
                      {now === null ? "—" : `${now.toFixed(2)} €`}
                      {changed && <div style={{ fontSize: 11 }}>змінилася</div>}
                    </td>
                    <td style={{ ...tdStyle, ...monoStyle, fontWeight: 600 }}>
                      {(then * item.qty).toFixed(2)} €
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} style={{ ...tdStyle, fontWeight: 600, borderBottom: "none" }}>
                  Разом орієнтовно
                </td>
                <td style={{ ...tdStyle, ...monoStyle, fontWeight: 700, borderBottom: "none" }}>
                  {totalEur.toFixed(2)} €
                  {rate && (
                    <div style={{ fontWeight: 400, fontSize: 12 }}>
                      {(totalEur * Number(rate)).toLocaleString("uk-UA", { maximumFractionDigits: 0 })} ₴
                    </div>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p
          style={{
            fontSize: 12,
            marginTop: 12,
            color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
          }}
        >
          Ціни орієнтовні. Остаточна фіксується при виставленні рахунку.
        </p>
      </Panel>

      <Panel style={{ marginTop: 16 }}>
        <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>Журнал доступу</h2>
        <p style={{ fontSize: 12, margin: "0 0 12px", color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
          Хто відкривав цю заявку і що робив. Журнал живе окремо від заявки й переживає її видалення —
          інакше стирання даних стирало б і слід того, хто їх читав.
        </p>
        <div style={{ overflowX: "auto", maxHeight: 300, overflowY: "auto" }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>Коли</th>
                <th style={thStyle}>Хто</th>
                <th style={thStyle}>Дія</th>
                <th style={thStyle}>IP</th>
              </tr>
            </thead>
            <tbody>
              {journal.map((entry) => (
                <tr key={entry.id}>
                  <td style={{ ...tdStyle, ...monoStyle }}>{entry.at.toISOString().slice(0, 19).replace("T", " ")}</td>
                  <td style={tdStyle}>{entry.actor}</td>
                  <td style={{ ...tdStyle, ...monoStyle }}>{entry.action}</td>
                  <td style={{ ...tdStyle, ...monoStyle }}>{entry.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {owner && !request.anonymizedAt && (
        <Panel style={{ marginTop: 16 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>
            Видалення на запит клієнта
          </h2>
          <p style={{ fontSize: 13, margin: "0 0 12px", lineHeight: 1.55, maxWidth: "62ch" }}>
            Прибирає ім&apos;я, телефон, e-mail, реквізити, адресу й коментар. Номер, дата, статус і
            позиції лишаються. Дію неможливо скасувати. Автоматично те саме відбувається через{" "}
            {RETENTION_DAYS} днів.
          </p>
          <form action={erasePersonalDataAction}>
            <input type="hidden" name="id" value={request.id} />
            <button type="submit" className="btn-ghost" style={{ padding: "8px 16px", color: "#b3261e", borderColor: "#b3261e" }}>
              Видалити персональні дані
            </button>
          </form>
        </Panel>
      )}
    </div>
  );
}
