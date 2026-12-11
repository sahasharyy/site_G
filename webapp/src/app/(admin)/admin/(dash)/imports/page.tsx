import Link from "next/link";
import { prisma } from "@/lib/db";
import { isOwner } from "@/lib/admin-guard";
import { rollbackImportAction } from "@/lib/admin/import-actions";
import { IMPORT_KINDS } from "@/lib/admin/import-run";
import {
  PageTitle,
  Panel,
  Notice,
  Empty,
  StatusChip,
  tableStyle,
  thStyle,
  tdStyle,
  monoStyle,
  inputStyle,
  Label,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/**
 * Import: upload, journal, rollback (contract §9).
 *
 * Nothing uploaded here reaches the catalogue directly. A file is parsed and
 * judged first, and the operator sees the verdict before anything is written —
 * which is what makes "a corrupt file changes nothing" a property of the
 * design rather than a hope.
 *
 * Every applied run keeps the snapshot it was taken against, so undoing it is
 * one button rather than a restore from backup.
 */
export default async function ImportsPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.searchParams;
  const owner = await isOwner();

  const logs = await prisma.importLog.findMany({
    orderBy: { startedAt: "desc" },
    take: 40,
    include: { snapshot: { select: { id: true, restoredAt: true, restoredBy: true } } },
  });

  const message = typeof params.message === "string" ? params.message : "";

  return (
    <div>
      <PageTitle hint="Вивантаження — це повний знімок. Артикул, якого немає у файлі, знімається з публікації, але не видаляється. Ціна, назва й наявність приходять звідси; описи, SEO і прапорець публікації — ні.">
        Імпорт
      </PageTitle>

      {params.saved === "applied" && <Notice kind="ok">Файл застосовано.</Notice>}
      {params.search === "stale" && (
        <Notice kind="error">
          Пошуковий індекс не оновився: каталог і пошук показують дані до імпорту. Перебудуйте його командою{" "}
          <code>docker compose run --rm migrate npm run reindex</code>.
        </Notice>
      )}
      {params.saved === "discarded" && <Notice kind="ok">Попередній перегляд відкинуто.</Notice>}
      {params.saved === "rolledback" && (
        <Notice kind="ok">Відкат виконано — база й пошуковий індекс повернені разом.</Notice>
      )}
      {params.error === "rejected" && (
        <Notice kind="error">
          Файл відхилено валідацією. Нічого не записано — причини в журналі нижче.
        </Notice>
      )}
      {params.error === "expired" && (
        <Notice kind="warn">Попередній перегляд застарів. Завантажте файл ще раз.</Notice>
      )}
      {params.error === "file" && <Notice kind="error">Оберіть файл.</Notice>}
      {params.error === "kind" && <Notice kind="error">Невідомий тип файла.</Notice>}
      {params.error === "too_large" && <Notice kind="error">Файл більший за 25 МБ.</Notice>}
      {params.error === "apply" && <Notice kind="error">Не вдалося застосувати: {message}</Notice>}
      {params.error === "rollback" && <Notice kind="error">Відкат не вдався: {message}</Notice>}

      <Panel style={{ marginBottom: 22, maxWidth: 620 }}>
        <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>
          Завантажити файл
        </h2>
        {/* A route, not a Server Action: those refuse bodies over 1 MB (see the route). */}
        <form action="/api/admin/imports" method="post" encType="multipart/form-data">
          <label style={{ display: "block", marginBottom: 12 }}>
            <Label>Тип файла</Label>
            <select name="kind" defaultValue="products" style={inputStyle} aria-label="Тип файла">
              {IMPORT_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "block", marginBottom: 14 }}>
            <Label>CSV</Label>
            <input type="file" name="file" accept=".csv,text/csv" required style={inputStyle} />
          </label>
          <button type="submit" className="btn" style={{ padding: "9px 18px" }}>
            Перевірити файл
          </button>
          <p
            style={{
              fontSize: 12,
              margin: "10px 0 0",
              color: "color-mix(in srgb,var(--color-text) 65%,transparent)",
            }}
          >
            Файл спершу перевіряється й показується для підтвердження. До підтвердження база не
            змінюється.
          </p>
        </form>
      </Panel>

      <h2 style={{ font: "600 17px/1.2 var(--font-heading)", margin: "0 0 12px" }}>Журнал</h2>

      {logs.length === 0 ? (
        <Empty>Імпортів ще не було.</Empty>
      ) : (
        <Panel>
          <div style={{ overflowX: "auto" }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Коли</th>
                  <th style={thStyle}>Файл</th>
                  <th style={thStyle}>Тип</th>
                  <th style={thStyle}>Статус</th>
                  <th style={thStyle}>Рядків</th>
                  <th style={thStyle}>Хто</th>
                  <th style={thStyle}>Відкат</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const errors = Array.isArray(log.errors) ? log.errors : [];
                  return (
                    <tr key={log.id}>
                      <td style={{ ...tdStyle, ...monoStyle }}>
                        {log.startedAt.toISOString().slice(0, 16).replace("T", " ")}
                      </td>
                      <td style={tdStyle}>
                        {log.fileName}
                        {errors.length > 0 && (
                          <details style={{ marginTop: 6 }}>
                            <summary style={{ fontSize: 12, cursor: "pointer", color: "#b3261e" }}>
                              {errors.length} зауваж.
                            </summary>
                            <ul style={{ fontSize: 12, margin: "6px 0 0", paddingLeft: 18 }}>
                              {errors.slice(0, 25).map((e, i) => (
                                <li key={i} style={{ marginBottom: 3 }}>
                                  {typeof e === "object" && e !== null
                                    ? `${(e as Record<string, unknown>).row ?? ""} ${
                                        (e as Record<string, unknown>).message ??
                                        JSON.stringify(e)
                                      }`
                                    : String(e)}
                                </li>
                              ))}
                              {errors.length > 25 && <li>…ще {errors.length - 25}</li>}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td style={{ ...tdStyle, ...monoStyle }}>{log.kind.toLowerCase()}</td>
                      <td style={tdStyle}>
                        <StatusChip status={log.status} />
                      </td>
                      <td style={{ ...tdStyle, ...monoStyle }}>
                        {log.rowsAccepted}/{log.rowsTotal}
                        {log.rowsRejected > 0 && (
                          <div style={{ fontSize: 12, color: "#b3261e" }}>
                            −{log.rowsRejected}
                          </div>
                        )}
                      </td>
                      <td style={tdStyle}>{log.createdBy ?? "—"}</td>
                      <td style={tdStyle}>
                        {log.snapshot?.restoredAt ? (
                          <span style={{ fontSize: 12, opacity: 0.7 }}>
                            відкочено {log.snapshot.restoredAt.toISOString().slice(0, 10)}
                          </span>
                        ) : log.snapshotId && log.status === "APPLIED" && owner ? (
                          <form action={rollbackImportAction}>
                            <input type="hidden" name="snapshotId" value={log.snapshotId} />
                            <button
                              type="submit"
                              className="btn-ghost"
                              style={{ padding: "4px 9px", fontSize: 12 }}
                            >
                              Відкотити
                            </button>
                          </form>
                        ) : (
                          <span style={{ opacity: 0.4 }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      <p style={{ fontSize: 12, marginTop: 14, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
        Відкат повертає стан бази <em>і</em> пошукового індексу разом — інакше вітрина й пошук
        починають розповідати різне. <Link href="/admin/prices">Перевизначення цін</Link> відкат
        імпорту не чіпає.
      </p>
    </div>
  );
}
