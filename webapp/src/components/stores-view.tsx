"use client";

import { useState } from "react";
import { useLang } from "@/context/lang-context";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { StoreDTO } from "@/lib/types";

export function StoresView({ stores }: { stores: StoreDTO[] }) {
  const { lang, t } = useLang();
  const [city, setCity] = useState("all");

  const seen = new Set<string>();
  const chips: { id: string; label: string }[] = [{ id: "all", label: t.allCities }];
  for (const s of stores) {
    if (!seen.has(s.cityUa)) {
      seen.add(s.cityUa);
      chips.push({ id: s.cityUa, label: lang === "en" ? s.cityEn : s.cityUa });
    }
  }

  const filtered = stores.filter((s) => city === "all" || s.cityUa === city);

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <h1 style={{ margin: "0 0 8px", fontSize: 34, textTransform: "uppercase" }}>{t.storesW}</h1>
      <p style={{ margin: "0 0 20px", maxWidth: "60ch", fontSize: 15, color: "color-mix(in srgb,var(--color-text) 68%,transparent)" }}>{t.storesIntro}</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 22 }}>
        {chips.map((c) => {
          const active = city === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setCity(c.id)}
              style={{
                padding: "7px 14px",
                border: "1px solid var(--color-divider)",
                background: active ? "var(--color-accent)" : "transparent",
                color: active ? "var(--color-bg)" : "var(--color-text)",
                cursor: "pointer",
                font: "600 13px/1 var(--font-heading)",
              }}
            >
              {c.label}
            </button>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 20 }}>
        {filtered.map((s) => (
          <div key={s.id} className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 10 }}>
            <BlueprintCorners />
            <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "var(--color-accent)" }}>{lang === "en" ? s.cityEn : s.cityUa}</span>
            <h3 style={{ margin: 0, fontSize: 20, textTransform: "uppercase" }}>{s.name}</h3>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14, color: "color-mix(in srgb,var(--color-text) 68%,transparent)" }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none", marginTop: 2 }}>
                <path d="M12 21s-7-6-7-11a7 7 0 0 1 14 0c0 5-7 11-7 11z" /><circle cx="12" cy="10" r="2.4" />
              </svg>
              <span>{s.addr}</span>
            </div>
            <div style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 68%,transparent)", borderTop: "1px solid var(--color-divider)", paddingTop: 10, marginTop: 2 }}>
              {t.phoneW}: {s.phone}
            </div>
            <div style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
              {t.hoursW}: {lang === "en" ? s.hoursEn : s.hoursUa}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
