"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { money } from "@/lib/money";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { OrderDTO } from "@/lib/types";

function ConfirmationInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { lang, t } = useLang();
  const no = searchParams.get("no") || "";
  const [order, setOrder] = useState<OrderDTO | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!no) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLoading(false);
      return;
    }
    fetch(`/api/orders/${encodeURIComponent(no)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setOrder(data?.order ?? null))
      .finally(() => setLoading(false));
  }, [no]);

  return (
    <div style={{ padding: "56px 0 40px", display: "grid", placeItems: "center" }}>
      <div className="blueprint" style={{ background: "transparent", maxWidth: 560, width: "100%", padding: 44, textAlign: "center", display: "flex", flexDirection: "column", alignItems: "center", gap: 16 }}>
        <BlueprintCorners />
        <div style={{ width: 66, height: 66, display: "grid", placeItems: "center", border: "1px solid var(--color-accent)", color: "var(--color-accent)" }}>
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
        </div>
        <h1 style={{ margin: "6px 0 0", fontSize: 32, textTransform: "uppercase" }}>{t.confirmTitle}</h1>
        <p style={{ margin: 0, fontSize: 15, color: "color-mix(in srgb,var(--color-text) 70%,transparent)", maxWidth: "42ch" }}>{t.confirmSub}</p>
        {!loading && order && (
          <div style={{ display: "flex", gap: 28, margin: "10px 0", flexWrap: "wrap", justifyContent: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.orderNo}</span>
              <span style={{ font: "600 22px/1 var(--font-heading)", color: "var(--color-accent)" }}>{order.no}</span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.total}</span>
              <span style={{ font: "600 22px/1 var(--font-heading)" }}>{money(order.total, lang)}</span>
            </div>
          </div>
        )}
        <div style={{ display: "flex", gap: 10, marginTop: 6, flexWrap: "wrap", justifyContent: "center" }}>
          <button type="button" className="btn btn-primary" onClick={() => router.push("/")} style={{ height: 44, paddingInline: 24 }}>{t.continue}</button>
          <button type="button" className="btn btn-secondary" onClick={() => router.push("/orders")} style={{ height: 44, paddingInline: 24 }}>{t.trackW}</button>
        </div>
      </div>
    </div>
  );
}

export default function ConfirmationPage() {
  return (
    <Suspense fallback={null}>
      <ConfirmationInner />
    </Suspense>
  );
}
