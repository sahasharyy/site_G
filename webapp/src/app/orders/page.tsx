"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useMyOrders } from "@/context/my-orders-context";
import { useCatalog } from "@/context/catalog-context";
import { CategoryIcon } from "@/lib/icons";
import { money } from "@/lib/money";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { OrderDTO } from "@/lib/types";

export default function OrdersPage() {
  const router = useRouter();
  const { lang, t } = useLang();
  const myOrders = useMyOrders();
  const { categoryById } = useCatalog();
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [lookup, setLookup] = useState<OrderDTO | null>(null);
  const [lookupTried, setLookupTried] = useState(false);
  const [trackInput, setTrackInput] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (myOrders.orderNos.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setOrders([]);
      setLoaded(true);
      return;
    }
    fetch(`/api/orders/mine?nos=${encodeURIComponent(myOrders.orderNos.join(","))}`)
      .then((r) => r.json())
      .then((data) => setOrders(data.orders ?? []))
      .finally(() => setLoaded(true));
  }, [myOrders.orderNos]);

  useEffect(() => {
    const q = trackInput.trim();
    if (q.length < 4) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLookup(null);
      setLookupTried(false);
      return;
    }
    let cancelled = false;
    setLookupTried(false);
    const timer = setTimeout(() => {
      fetch(`/api/orders/${encodeURIComponent(q)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (cancelled) return;
          setLookup(data?.order ?? null);
          setLookupTried(true);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trackInput]);

  const q = trackInput.trim().toUpperCase();
  const known = q ? orders.filter((o) => o.no.toUpperCase().includes(q)) : orders;
  const extra = lookup && !known.some((o) => o.no === lookup.no) ? [lookup] : [];
  const displayed = [...extra, ...known];
  const noMatch = q !== "" && displayed.length === 0 && (lookupTried || known.length === 0) && loaded;

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 14 }}>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push("/"); }} style={{ textDecoration: "none", color: "inherit" }}>{t.home}</a>
        <span>/</span>
        <span style={{ color: "var(--color-text)" }}>{t.ordersW}</span>
      </div>
      <h1 style={{ margin: "0 0 18px", fontSize: 34, textTransform: "uppercase" }}>{t.ordersW}</h1>

      {loaded && orders.length === 0 && !trackInput ? (
        <div className="blueprint" style={{ padding: 56, textAlign: "center", background: "transparent" }}>
          <BlueprintCorners />
          <p style={{ margin: "0 0 20px", fontSize: 17, color: "color-mix(in srgb,var(--color-text) 62%,transparent)" }}>{t.ordersEmpty}</p>
          <button type="button" className="btn btn-primary" onClick={() => router.push("/")} style={{ height: 44, paddingInline: 22 }}>{t.continue}</button>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 760 }}>
          <div style={{ maxWidth: 340 }}>
            <input className="input" value={trackInput} onChange={(e) => setTrackInput(e.target.value)} placeholder={t.trackPh} aria-label={t.trackW} />
          </div>
          {displayed.map((o) => {
            const shipLabel = o.ship === "NP" ? t.shipNP : o.ship === "COURIER" ? t.shipCourier : t.shipPickup;
            return (
              <div key={o.no} className="blueprint" style={{ background: "transparent", padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
                <BlueprintCorners />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                    <span style={{ font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>{t.orderW}</span>
                    <span style={{ font: "600 20px/1 var(--font-heading)", color: "var(--color-accent)" }}>{o.no}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 2, textAlign: "right" }}>
                    <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
                      {new Date(o.createdAt).toLocaleDateString(lang === "en" ? "en-US" : "uk-UA")} · {shipLabel}
                    </span>
                    <span style={{ font: "600 18px/1 var(--font-heading)" }}>{money(o.total, lang)}</span>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "flex-start", gap: 0 }}>
                  {t.steps.map((label, i) => {
                    const done = i <= o.status;
                    return (
                      <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 6, position: "relative" }}>
                        <div
                          style={{
                            width: 26, height: 26, borderRadius: "50%",
                            background: done ? "var(--color-accent)" : "var(--color-bg)",
                            border: "1px solid var(--color-accent)",
                            display: "grid", placeItems: "center",
                            color: done ? "var(--color-bg)" : "color-mix(in srgb,var(--color-text) 40%,transparent)",
                            zIndex: 1,
                          }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
                        </div>
                        <span style={{ fontSize: 11, textAlign: "center", color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{label}</span>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", borderTop: "1px solid var(--color-divider)", paddingTop: 14 }}>
                  {o.items.map((it, idx) => {
                    const cat = categoryById.get(it.catSnap);
                    const label = it.nameSnap + " × " + it.qty;
                    return (
                      <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{ width: 34, height: 34, flex: "none", display: "grid", placeItems: "center", border: "1px solid var(--color-divider)", backgroundColor: "var(--color-surface)", color: "var(--color-accent)" }}>
                          <CategoryIcon cat={cat?.icon ?? it.catSnap} size={18} />
                        </div>
                        <span style={{ fontSize: 13 }}>{label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {noMatch && <p style={{ fontSize: 14, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{t.ordersEmpty}</p>}
        </div>
      )}
    </div>
  );
}
