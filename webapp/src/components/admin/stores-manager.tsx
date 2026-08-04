"use client";

import { useState } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { StoreDTO } from "@/lib/types";

interface Draft {
  id: number | null;
  cityUa: string;
  cityEn: string;
  name: string;
  addr: string;
  phone: string;
  hoursUa: string;
  hoursEn: string;
}

function emptyDraft(): Draft {
  return { id: null, cityUa: "", cityEn: "", name: "", addr: "", phone: "", hoursUa: "Пн–Сб 10:00–20:00", hoursEn: "Mon–Sat 10:00–20:00" };
}

function toDraft(s: StoreDTO): Draft {
  return { id: s.id, cityUa: s.cityUa, cityEn: s.cityEn, name: s.name, addr: s.addr, phone: s.phone, hoursUa: s.hoursUa, hoursEn: s.hoursEn };
}

export function StoresManager({ initialStores }: { initialStores: StoreDTO[] }) {
  const [stores, setStores] = useState(initialStores);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const gridTwo = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 } as const;
  const isNew = editing?.id === null;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(isNew ? "/api/admin/stores" : `/api/admin/stores/${editing.id}`, {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save the store.");
        return;
      }
      setStores((prev) => {
        const next = prev.filter((s) => s.id !== data.store.id);
        return [...next, data.store].sort((a, b) => a.id - b.id);
      });
      setEditing(null);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (s: StoreDTO) => {
    if (!confirm(`Delete "${s.name}" (${s.cityEn})?`)) return;
    const res = await fetch(`/api/admin/stores/${s.id}`, { method: "DELETE" });
    if (res.ok) setStores((prev) => prev.filter((x) => x.id !== s.id));
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Stores</h1>
        {!editing && (
          <button type="button" className="btn btn-primary" onClick={() => { setEditing(emptyDraft()); setError(null); }} style={{ height: 40 }}>
            + New store
          </button>
        )}
      </div>

      {error && <div style={{ padding: "10px 14px", border: "1px solid #c0392b", color: "#c0392b", fontSize: 14 }}>{error}</div>}

      {editing ? (
        <form onSubmit={save} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 720 }}>
          <BlueprintCorners />
          <h2 style={{ margin: 0, fontSize: 18, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--color-accent)" }}>
            {isNew ? "New store" : editing.name || "Edit store"}
          </h2>
          <div style={gridTwo}>
            <label className="field"><label>City (UA)</label><input className="input" value={editing.cityUa} onChange={(e) => setEditing({ ...editing, cityUa: e.target.value })} required /></label>
            <label className="field"><label>City (EN)</label><input className="input" value={editing.cityEn} onChange={(e) => setEditing({ ...editing, cityEn: e.target.value })} required /></label>
          </div>
          <label className="field"><label>Store name</label><input className="input" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required /></label>
          <label className="field"><label>Address</label><input className="input" value={editing.addr} onChange={(e) => setEditing({ ...editing, addr: e.target.value })} required /></label>
          <label className="field"><label>Phone</label><input className="input" value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} required /></label>
          <div style={gridTwo}>
            <label className="field"><label>Hours (UA)</label><input className="input" value={editing.hoursUa} onChange={(e) => setEditing({ ...editing, hoursUa: e.target.value })} /></label>
            <label className="field"><label>Hours (EN)</label><input className="input" value={editing.hoursEn} onChange={(e) => setEditing({ ...editing, hoursEn: e.target.value })} /></label>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 42, paddingInline: 22 }}>{isNew ? "Create store" : "Save changes"}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { setEditing(null); setError(null); }} disabled={busy} style={{ height: 42 }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="blueprint" style={{ background: "transparent", overflowX: "auto" }}>
          <BlueprintCorners />
          <table className="table" style={{ margin: 0, minWidth: 640 }}>
            <thead>
              <tr>
                <th>City</th>
                <th>Store</th>
                <th>Address</th>
                <th>Phone</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s.id}>
                  <td>{s.cityEn}</td>
                  <td style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>{s.name}</td>
                  <td style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{s.addr}</td>
                  <td style={{ fontSize: 13 }}>{s.phone}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button type="button" className="btn btn-ghost" onClick={() => { setEditing(toDraft(s)); setError(null); }}>Edit</button>
                    <button type="button" className="btn btn-ghost" style={{ color: "#c0392b" }} onClick={() => remove(s)}>Delete</button>
                  </td>
                </tr>
              ))}
              {stores.length === 0 && (
                <tr><td colSpan={5} style={{ color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No stores yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
