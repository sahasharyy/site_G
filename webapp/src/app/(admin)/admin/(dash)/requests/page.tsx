import Link from "next/link";
import { prisma } from "@/lib/db";
import { withinRetention, RETENTION_DAYS } from "@/lib/admin/personal-data";
import {
  PageTitle,
  Panel,
  Empty,
  StatusChip,
  tableStyle,
  thStyle,
  tdStyle,
  monoStyle,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

const STATUSES = ["NEW", "IN_PROGRESS", "INVOICED", "CLOSED", "CANCELLED"] as const;
const PER_PAGE = 50;

/**
 * Customer requests.
 *
 * The list deliberately shows a name and a status and not a phone number or an
 * address. Those exist on the detail page, one click away, for the person
 * actually working the request — a screen that puts everyone's contact details
 * on one page is a screen that gets left open on a shared monitor.
 */
export default async function RequestsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.searchParams;
  const status = typeof params.status === "string" ? params.status : "";
  const page = Math.max(1, Number.parseInt(String(params.page ?? "1"), 10) || 1);

  // Retention is applied at read time, not only by the nightly sweep: a request
  // past its window stops being visible on the day it falls due, whether or not
  // the scheduled task has run.
  const where = {
    ...withinRetention(),
    ...((STATUSES as readonly string[]).includes(status)
      ? { status: status as (typeof STATUSES)[number] }
      : {}),
  };

  const [requests, total, counts] = await Promise.all([
    prisma.orderRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PER_PAGE,
      take: PER_PAGE,
      select: {
        id: true,
        no: true,
        createdAt: true,
        status: true,
        name: true,
        company: true,
        anonymizedAt: true,
        _count: { select: { items: true } },
      },
    }),
    prisma.orderRequest.count({ where }),
    prisma.orderRequest.groupBy({ by: ["status"], _count: true, where: withinRetention() }),
  ]);

  const countOf = (s: string) => counts.find((c) => c.status === s)?._count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));

  return (
    <div>
      <PageTitle
        hint={`Сайт не оформлює замовлення і не виставляє рахунки. Це заявки: менеджер зв'язується з клієнтом, узгоджує наявність і виставляє рахунок у 1С. Персональні дані зберігаються ${RETENTION_DAYS} днів — старші заявки не показуються тут і очищаються плановою задачею.`}
      >
        Заявки
      </PageTitle>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        <Link
          href="/admin/requests"
          className={status === "" ? "btn" : "btn-ghost"}
          style={{ padding: "5px 12px", fontSize: 13 }}
        >
          Усі ({counts.reduce((n, c) => n + c._count, 0)})
        </Link>
        {STATUSES.map((s) => (
          <Link
            key={s}
            href={`/admin/requests?status=${s}`}
            className={status === s ? "btn" : "btn-ghost"}
            style={{ padding: "5px 12px", fontSize: 13 }}
          >
            {s.replace("_", " ")} ({countOf(s)})
          </Link>
        ))}
      </div>

      {requests.length === 0 ? (
        <Empty>Заявок немає. Вони з’являються тут, щойно клієнт надішле форму з вітрини.</Empty>
      ) : (
        <Panel>
          <div style={{ overflowX: "auto" }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Номер</th>
                  <th style={thStyle}>Дата</th>
                  <th style={thStyle}>Клієнт</th>
                  <th style={thStyle}>Позицій</th>
                  <th style={thStyle}>Статус</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td style={{ ...tdStyle, ...monoStyle }}>
                      <Link href={`/admin/requests/${r.id}`} style={{ color: "var(--color-accent)" }}>
                        {r.no}
                      </Link>
                    </td>
                    <td style={{ ...tdStyle, ...monoStyle }}>
                      {r.createdAt.toISOString().slice(0, 16).replace("T", " ")}
                    </td>
                    <td style={tdStyle}>
                      {r.anonymizedAt ? (
                        <span style={{ opacity: 0.55, fontStyle: "italic" }}>
                          персональні дані видалено
                        </span>
                      ) : (
                        <>
                          {r.name}
                          {r.company && (
                            <div style={{ fontSize: 12, opacity: 0.7 }}>{r.company}</div>
                          )}
                        </>
                      )}
                    </td>
                    <td style={tdStyle}>{r._count.items}</td>
                    <td style={tdStyle}>
                      <StatusChip status={r.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {pages > 1 && (
        <div style={{ display: "flex", gap: 6, marginTop: 16, flexWrap: "wrap" }}>
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
            <Link
              key={n}
              href={`/admin/requests?${status ? `status=${status}&` : ""}page=${n}`}
              className={n === page ? "btn" : "btn-ghost"}
              style={{ padding: "4px 10px", fontSize: 13 }}
            >
              {n}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
