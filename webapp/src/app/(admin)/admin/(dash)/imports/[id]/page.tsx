import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { isOwner } from "@/lib/admin-guard";
import { readStaged, validateStaged } from "@/lib/admin/import-run";
import { confirmImportAction, discardImportAction } from "@/lib/admin/import-actions";
import {
  PageTitle,
  Panel,
  Notice,
  tableStyle,
  thStyle,
  tdStyle,
  monoStyle,
} from "@/components/admin/ui";

export const dynamic = "force-dynamic";

/**
 * The preview a person approves before anything is written.
 *
 * Three outcomes, and the page looks different for each:
 *
 *   - **rejected** — nothing may be applied, and the reasons are listed. There
 *     is no button, because the gateway will refuse it anyway and offering one
 *     would suggest otherwise.
 *   - **needs confirmation** — a volume anomaly, or a price-override file,
 *     which the contract says always stops here. The figures that triggered it
 *     are shown, because "confirm?" without them is not a decision.
 *   - **accepted** — the counts, and a button.
 */
export default async function ImportPreviewPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;

  const staged = await readStaged(id);
  if (!staged) notFound();

  const result = await validateStaged(prisma, staged);

  const rejected = result.verdict === "rejected";
  const needsConfirmation = result.verdict === "needs_confirmation";
  // Price overrides are applied by the owner only (see confirmImportAction).
  const ownerOnly = result.kind === "price_overrides" && !(await isOwner());

  return (
    <div>
      <Link href="/admin/imports" style={{ fontSize: 13, color: "var(--color-accent)" }}>
        ← Імпорт
      </Link>

      <div style={{ marginTop: 10 }}>
        <PageTitle>Перевірка файла</PageTitle>
      </div>

      <Panel style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 28, flexWrap: "wrap", fontSize: 14 }}>
          <div>
            <div style={{ opacity: 0.6, fontSize: 12 }}>Файл</div>
            <div style={monoStyle}>{staged.meta.fileName}</div>
          </div>
          <div>
            <div style={{ opacity: 0.6, fontSize: 12 }}>Тип</div>
            <div style={monoStyle}>{result.kind}</div>
          </div>
          <div>
            <div style={{ opacity: 0.6, fontSize: 12 }}>Рядків</div>
            <div style={monoStyle}>{result.rowsTotal}</div>
          </div>
          <div>
            <div style={{ opacity: 0.6, fontSize: 12 }}>Приймається</div>
            <div style={{ ...monoStyle, color: "#1c7c3f", fontWeight: 600 }}>{result.rowsAccepted}</div>
          </div>
          <div>
            <div style={{ opacity: 0.6, fontSize: 12 }}>Відхилено</div>
            <div style={{ ...monoStyle, color: result.rowsRejected ? "#b3261e" : undefined }}>
              {result.rowsRejected}
            </div>
          </div>
        </div>
      </Panel>

      {rejected && (
        <Notice kind="error">
          Файл відхилено. Застосувати його не можна, і нічого не буде записано.
        </Notice>
      )}
      {needsConfirmation && (
        <Notice kind="warn">
          Файл потребує підтвердження людиною — або через обсяг змін, або тому, що це
          перевизначення цін, для яких перегляд обов’язковий завжди.
        </Notice>
      )}

      {result.anomalies && (
        <Panel style={{ marginBottom: 16 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>
            Обсяг змін
          </h2>
          <pre
            style={{
              fontSize: 12,
              margin: 0,
              whiteSpace: "pre-wrap",
              fontFamily: "var(--font-mono, monospace)",
            }}
          >
            {JSON.stringify(result.anomalies, null, 2)}
          </pre>
        </Panel>
      )}

      {result.preview && result.preview.length > 0 && (
        <Panel style={{ marginBottom: 16 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 4px" }}>
            Що зміниться в цінах
          </h2>
          <p style={{ fontSize: 12, margin: "0 0 12px", color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>
            Цю таблицю треба переглянути перед застосуванням — контракт вимагає цього для кожного
            файла перевизначень, незалежно від розміру.
          </p>
          <div style={{ overflowX: "auto" }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Артикул</th>
                  <th style={thStyle}>Назва</th>
                  <th style={thStyle}>Було</th>
                  <th style={thStyle}>Стане</th>
                  <th style={thStyle}>Різниця</th>
                </tr>
              </thead>
              <tbody>
                {result.preview.slice(0, 200).map((line, i) => (
                  <tr key={`${line.article}-${i}`}>
                    <td style={{ ...tdStyle, ...monoStyle }}>{line.article}</td>
                    <td style={tdStyle}>{line.nameUk ?? ""}</td>
                    <td style={{ ...tdStyle, ...monoStyle }}>
                      {line.currentPriceEur === null ? "—" : `${line.currentPriceEur} €`}
                    </td>
                    <td style={{ ...tdStyle, ...monoStyle, fontWeight: 600 }}>{line.newPriceEur} €</td>
                    <td
                      style={{
                        ...tdStyle,
                        ...monoStyle,
                        color: line.exceedsThreshold || line.unverifiable ? "#b3261e" : undefined,
                        fontWeight: line.exceedsThreshold || line.unverifiable ? 600 : 400,
                      }}
                    >
                      {line.deltaRatio === null
                        ? "не перевірено"
                        : `${(line.deltaRatio * 100).toFixed(1)} %`}
                      {line.unverifiable && (
                        <div style={{ fontSize: 11 }}>немає з чим порівняти</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.preview.length > 200 && (
            <p style={{ fontSize: 12, marginTop: 10 }}>…показано 200 з {result.preview.length}.</p>
          )}
        </Panel>
      )}

      {result.issues.length > 0 && (
        <Panel style={{ marginBottom: 16 }}>
          <h2 style={{ font: "600 15px/1.2 var(--font-heading)", margin: "0 0 12px" }}>
            Зауваження — {result.issues.length}
          </h2>
          <div style={{ overflowX: "auto", maxHeight: 420, overflowY: "auto" }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>Рівень</th>
                  <th style={thStyle}>Рядок</th>
                  <th style={thStyle}>Колонка</th>
                  <th style={thStyle}>Що не так</th>
                </tr>
              </thead>
              <tbody>
                {result.issues.slice(0, 300).map((issue, i) => (
                  <tr key={i}>
                    <td style={{ ...tdStyle, ...monoStyle }}>{issue.level}</td>
                    <td style={{ ...tdStyle, ...monoStyle }}>{issue.row ?? ""}</td>
                    <td style={{ ...tdStyle, ...monoStyle }}>{issue.column ?? ""}</td>
                    <td style={tdStyle}>{issue.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.issues.length > 300 && (
            <p style={{ fontSize: 12, marginTop: 10 }}>…показано 300 з {result.issues.length}.</p>
          )}
        </Panel>
      )}

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {!rejected && ownerOnly && (
          <Notice kind="warn">
            Цінові перевизначення застосовує лише власник. Файл перевірено — передайте його власнику або
            відкиньте.
          </Notice>
        )}
        {!rejected && !ownerOnly && (
          <form action={confirmImportAction}>
            <input type="hidden" name="id" value={id} />
            <button type="submit" className="btn" style={{ padding: "10px 20px" }}>
              {needsConfirmation ? "Підтвердити і застосувати" : "Застосувати"}
            </button>
          </form>
        )}
        <form action={discardImportAction}>
          <input type="hidden" name="id" value={id} />
          <button type="submit" className="btn-ghost" style={{ padding: "10px 20px" }}>
            Відкинути
          </button>
        </form>
      </div>
    </div>
  );
}
