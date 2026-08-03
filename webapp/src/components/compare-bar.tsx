"use client";

import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCompare } from "@/context/compare-context";

export function CompareBar() {
  const router = useRouter();
  const { t } = useLang();
  const compare = useCompare();

  if (compare.ids.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        left: 24,
        bottom: 24,
        zIndex: 52,
        display: "flex",
        alignItems: "center",
        gap: 16,
        background: "var(--color-bg)",
        border: "1px solid var(--color-divider)",
        boxShadow: "var(--shadow-lg)",
        padding: "12px 16px",
      }}
    >
      <span style={{ fontSize: 14, fontWeight: 500 }}>{t.compareBar(compare.ids.length)}</span>
      <button type="button" className="btn btn-primary" onClick={() => router.push("/compare")}>
        {t.compareW}
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => compare.clear()}>
        {t.clearW}
      </button>
    </div>
  );
}
