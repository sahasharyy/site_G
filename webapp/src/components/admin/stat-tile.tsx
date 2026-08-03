import type { ReactNode } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";

export function StatTile({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  return (
    <div className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 6 }}>
      <BlueprintCorners />
      <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
        {label}
      </span>
      <span style={{ font: "600 30px/1 var(--font-heading)" }}>{value}</span>
      {sub && <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{sub}</span>}
    </div>
  );
}
