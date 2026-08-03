"use client";

import { useEffect, useState } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { PromoCodeDTO } from "@/lib/types";

export function PromosManager() {
  const [promos, setPromos] = useState<PromoCodeDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [newCode, setNewCode] = useState("");
  const [newRate, setNewRate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => {
    fetch("/api/admin/promos")
      .then((r) => r.json())
      .then((data) => setPromos(data.promos ?? []))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/promos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: newCode, rate: Number(newRate) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create promo.");
        return;
      }
      setPromos((prev) => [...prev, data.promo].sort((a, b) => a.code.localeCompare(b.code)));
      setNewCode("");
      setNewRate("");
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (p: PromoCodeDTO) => {
    const res = await fetch(`/api/admin/promos/${encodeURIComponent(p.code)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !p.active }),
    });
    const data = await res.json();
    if (res.ok) setPromos((prev) => prev.map((x) => (x.code === p.code ? data.promo : x)));
  };

  const remove = async (p: PromoCodeDTO) => {
    if (!confirm(`Delete promo "${p.code}"?`)) return;
    const res = await fetch(`/api/admin/promos/${encodeURIComponent(p.code)}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) {
      setPromos((prev) => prev.filter((x) => x.code !== p.code));
    } else {
      setError(data.error ?? "Could not delete promo.");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 720 }}>
      <form onSubmit={create} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", gap: 12, alignItems: "end", flexWrap: "wrap" }}>
        <BlueprintCorners />
        <label className="field" style={{ margin: 0, flex: 1, minWidth: 160 }}>
          <label>New code</label>
          <input className="input" value={newCode} onChange={(e) => setNewCode(e.target.value.toUpperCase())} placeholder="SUMMER25" required />
        </label>
        <label className="field" style={{ margin: 0, width: 160 }}>
          <label>Rate (0–1)</label>
          <input className="input" type="number" step="0.01" min={0.01} max={0.99} value={newRate} onChange={(e) => setNewRate(e.target.value)} placeholder="0.25" required />
        </label>
        <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 40 }}>Add promo</button>
      </form>

      {error && <div style={{ padding: "10px 14px", border: "1px solid #c0392b", color: "#c0392b", fontSize: 14 }}>{error}</div>}

      <div className="blueprint" style={{ background: "transparent" }}>
        <BlueprintCorners />
        {loading ? (
          <p style={{ padding: 20, margin: 0, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>Loading…</p>
        ) : promos.length === 0 ? (
          <p style={{ padding: 20, margin: 0, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No promo codes yet.</p>
        ) : (
          <table className="table" style={{ margin: 0 }}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Discount</th>
                <th>Active</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {promos.map((p) => (
                <tr key={p.code}>
                  <td style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>{p.code}</td>
                  <td>{Math.round(p.rate * 100)}%</td>
                  <td>
                    <button type="button" className="btn btn-secondary" style={{ height: 30 }} onClick={() => toggleActive(p)}>
                      {p.active ? "Active" : "Inactive"}
                    </button>
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <button type="button" className="btn btn-ghost" style={{ color: "#c0392b" }} onClick={() => remove(p)}>
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
