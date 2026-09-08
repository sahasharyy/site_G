/**
 * Shared admin furniture (D2).
 *
 * Server components. The admin panel may use JavaScript where it genuinely
 * helps — CLAUDE.md's no-script rule is about the storefront, which has to be
 * crawlable — but nothing here needs it, and a panel that works when a script
 * fails to load is one less thing to debug on someone else's laptop.
 */

import type { ReactNode } from "react";

export function PageTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div style={{ marginBottom: 22 }}>
      <h1 style={{ font: "600 26px/1.1 var(--font-heading)", letterSpacing: ".02em", margin: 0 }}>
        {children}
      </h1>
      {hint && (
        <p
          style={{
            fontSize: 13,
            margin: "8px 0 0",
            maxWidth: "70ch",
            lineHeight: 1.55,
            color: "color-mix(in srgb,var(--color-text) 62%,transparent)",
          }}
        >
          {hint}
        </p>
      )}
    </div>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: React.CSSProperties }) {
  return (
    <div className="blueprint" style={{ padding: "18px 20px", ...style }}>
      <i className="corner" />
      <i className="corner" />
      <i className="corner" />
      <i className="corner" />
      {children}
    </div>
  );
}

export function Notice({ kind, children }: { kind: "ok" | "warn" | "error"; children: ReactNode }) {
  const colour = kind === "ok" ? "#1c7c3f" : kind === "warn" ? "#8a6100" : "#b3261e";
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className="blueprint"
      style={{ padding: "11px 14px", marginBottom: 18, fontSize: 14, color: colour }}
    >
      {children}
    </div>
  );
}

export function Label({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: "block",
        font: "600 11px/1 var(--font-heading)",
        letterSpacing: ".1em",
        textTransform: "uppercase",
        color: "color-mix(in srgb,var(--color-text) 50%,transparent)",
        marginBottom: 6,
      }}
    >
      {children}
    </span>
  );
}

export const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  border: "1px solid var(--color-divider)",
  font: "inherit",
  background: "var(--color-bg)",
  color: "var(--color-text)",
};

export const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: 14,
};

export const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "9px 10px 9px 0",
  fontWeight: 600,
  borderBottom: "1px solid var(--color-divider)",
  whiteSpace: "nowrap",
};

export const tdStyle: React.CSSProperties = {
  padding: "10px 10px 10px 0",
  borderBottom: "1px solid var(--color-divider)",
  verticalAlign: "top",
};

export const monoStyle: React.CSSProperties = {
  fontFamily: "var(--font-mono, ui-monospace, monospace)",
  whiteSpace: "nowrap",
};

/** An empty state that says what to do, not merely that there is nothing. */
export function Empty({ children }: { children: ReactNode }) {
  return (
    <Panel style={{ padding: "26px 22px" }}>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6 }}>{children}</p>
    </Panel>
  );
}

const STATUS_COLOURS: Record<string, string> = {
  NEW: "#1a56b8",
  IN_PROGRESS: "#8a6100",
  INVOICED: "#1c7c3f",
  CLOSED: "#555",
  CANCELLED: "#b3261e",
  APPLIED: "#1c7c3f",
  REJECTED: "#b3261e",
  PENDING: "#8a6100",
  ROLLED_BACK: "#555",
};

export function StatusChip({ status }: { status: string }) {
  return (
    <span
      style={{
        display: "inline-block",
        padding: "2px 8px",
        fontSize: 11,
        fontWeight: 600,
        letterSpacing: ".06em",
        textTransform: "uppercase",
        border: `1px solid ${STATUS_COLOURS[status] ?? "var(--color-divider)"}`,
        color: STATUS_COLOURS[status] ?? "var(--color-text)",
      }}
    >
      {status.replace("_", " ")}
    </span>
  );
}
