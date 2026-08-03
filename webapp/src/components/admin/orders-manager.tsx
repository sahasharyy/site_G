"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { money } from "@/lib/money";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { OrderDTO } from "@/lib/types";

const STATUS_LABELS = ["Received", "Packing", "Shipped", "Delivered"];
const SHIP_LABELS: Record<string, string> = { NP: "Nova Poshta", COURIER: "Courier", PICKUP: "Pickup" };

export function OrdersManager() {
  const searchParams = useSearchParams();
  const focus = searchParams.get("focus");
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/admin/orders")
      .then((r) => r.json())
      .then((data) => setOrders(data.orders ?? []))
      .finally(() => setLoading(false));
  }, []);

  const setStatus = async (no: string, status: number) => {
    setBusy(no);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(no)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (res.ok) {
        setOrders((prev) => prev.map((o) => (o.no === no ? data.order : o)));
      }
    } finally {
      setBusy(null);
    }
  };

  if (loading) return <p style={{ color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>Loading…</p>;

  if (orders.length === 0) {
    return (
      <div className="blueprint" style={{ background: "transparent", padding: 40, textAlign: "center" }}>
        <BlueprintCorners />
        <p style={{ margin: 0, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No orders yet.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {orders.map((o) => {
        const highlighted = focus && o.no === focus;
        return (
          <div
            key={o.no}
            className="blueprint"
            style={{
              background: "transparent",
              padding: 22,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              outline: highlighted ? "2px solid var(--color-accent)" : "none",
              outlineOffset: 2,
            }}
          >
            <BlueprintCorners />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 10 }}>
              <div>
                <span style={{ font: "600 20px/1 var(--font-heading)", color: "var(--color-accent)" }}>{o.no}</span>
                <span style={{ marginLeft: 12, fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                  {new Date(o.createdAt).toLocaleString("en-GB")}
                </span>
              </div>
              <span style={{ font: "600 20px/1 var(--font-heading)" }}>{money(o.total, "en")}</span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 10, fontSize: 13 }}>
              <div><strong>{o.name}</strong><br />{o.phone}{o.email ? ` · ${o.email}` : ""}</div>
              <div>{SHIP_LABELS[o.ship] ?? o.ship}{o.city ? ` · ${o.city}` : ""}</div>
              <div style={{ color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
                Subtotal {money(o.subtotal, "en")}
                {o.discount > 0 ? ` · −${money(o.discount, "en")} (${o.promoCode})` : ""}
                {` · delivery ${o.deliveryCost === 0 ? "free" : money(o.deliveryCost, "en")}`}
              </div>
            </div>

            <div style={{ borderTop: "1px solid var(--color-divider)", paddingTop: 12, display: "flex", flexWrap: "wrap", gap: 14, fontSize: 13 }}>
              {o.items.map((it, i) => (
                <span key={i}>
                  {it.nameSnap} × {it.qty}
                  <span style={{ color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}> ({money(it.unitPrice, "en")})</span>
                </span>
              ))}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: "1px solid var(--color-divider)", paddingTop: 12 }}>
              <span style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: ".08em", color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginRight: 4 }}>Status</span>
              {STATUS_LABELS.map((label, i) => {
                const active = i === o.status;
                return (
                  <button
                    key={i}
                    type="button"
                    disabled={busy === o.no}
                    onClick={() => setStatus(o.no, i)}
                    className="btn"
                    style={{
                      height: 34,
                      background: active ? "var(--color-accent)" : "transparent",
                      color: active ? "var(--color-bg)" : "var(--color-text)",
                      borderColor: active ? "var(--color-accent)" : "var(--color-divider)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
