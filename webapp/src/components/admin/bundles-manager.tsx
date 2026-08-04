"use client";

import { useState } from "react";
import { money } from "@/lib/money";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { BundleDTO, ProductDTO } from "@/lib/types";

interface Draft {
  id: string;
  nameUa: string;
  nameEn: string;
  descUa: string;
  descEn: string;
  price: string;
  itemIds: string[];
}

function emptyDraft(): Draft {
  return { id: "", nameUa: "", nameEn: "", descUa: "", descEn: "", price: "", itemIds: [] };
}

function toDraft(b: BundleDTO): Draft {
  return {
    id: b.id,
    nameUa: b.nameUa,
    nameEn: b.nameEn,
    descUa: b.descUa,
    descEn: b.descEn,
    price: String(b.price),
    itemIds: b.items.map((it) => it.product.id),
  };
}

export function BundlesManager({ initialBundles, products }: { initialBundles: BundleDTO[]; products: ProductDTO[] }) {
  const [bundles, setBundles] = useState(initialBundles);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const priceById = new Map(products.map((p) => [p.id, p]));
  const gridTwo = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 } as const;

  const startNew = () => {
    setEditing(emptyDraft());
    setIsNew(true);
    setError(null);
  };
  const startEdit = (b: BundleDTO) => {
    setEditing(toDraft(b));
    setIsNew(false);
    setError(null);
  };
  const cancel = () => {
    setEditing(null);
    setError(null);
  };

  const toggleItem = (id: string) => {
    if (!editing) return;
    const has = editing.itemIds.includes(id);
    setEditing({ ...editing, itemIds: has ? editing.itemIds.filter((x) => x !== id) : [...editing.itemIds, id] });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    const payload = { ...editing, price: Number(editing.price) };
    try {
      const res = await fetch(isNew ? "/api/admin/bundles" : `/api/admin/bundles/${editing.id}`, {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save the bundle.");
        return;
      }
      setBundles((prev) => {
        const next = prev.filter((b) => b.id !== data.bundle.id);
        return [...next, data.bundle].sort((a, b) => a.id.localeCompare(b.id));
      });
      setEditing(null);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (b: BundleDTO) => {
    if (!confirm(`Delete bundle "${b.nameEn}"?`)) return;
    const res = await fetch(`/api/admin/bundles/${b.id}`, { method: "DELETE" });
    if (res.ok) setBundles((prev) => prev.filter((x) => x.id !== b.id));
  };

  const draftItemsTotal = editing ? editing.itemIds.reduce((a, id) => a + (priceById.get(id)?.price ?? 0), 0) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Bundles</h1>
        {!editing && (
          <button type="button" className="btn btn-primary" onClick={startNew} style={{ height: 40 }}>
            + New bundle
          </button>
        )}
      </div>

      {error && <div style={{ padding: "10px 14px", border: "1px solid #c0392b", color: "#c0392b", fontSize: 14 }}>{error}</div>}

      {editing ? (
        <form onSubmit={save} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 820 }}>
          <BlueprintCorners />
          <h2 style={{ margin: 0, fontSize: 18, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--color-accent)" }}>
            {isNew ? "New bundle" : editing.nameEn || "Edit bundle"}
          </h2>
          {isNew && (
            <label className="field"><label>Bundle ID (lowercase, unique)</label><input className="input" value={editing.id} onChange={(e) => setEditing({ ...editing, id: e.target.value })} required placeholder="e.g. bkitchen" /></label>
          )}
          <div style={gridTwo}>
            <label className="field"><label>Name (UA)</label><input className="input" value={editing.nameUa} onChange={(e) => setEditing({ ...editing, nameUa: e.target.value })} required /></label>
            <label className="field"><label>Name (EN)</label><input className="input" value={editing.nameEn} onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })} required /></label>
          </div>
          <div style={gridTwo}>
            <label className="field"><label>Description (UA)</label><textarea className="input" value={editing.descUa} onChange={(e) => setEditing({ ...editing, descUa: e.target.value })} /></label>
            <label className="field"><label>Description (EN)</label><textarea className="input" value={editing.descEn} onChange={(e) => setEditing({ ...editing, descEn: e.target.value })} /></label>
          </div>
          <label className="field" style={{ maxWidth: 240 }}>
            <label>Bundle price (₴) — items total {money(draftItemsTotal, "en")}</label>
            <input className="input" type="number" min={0} value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} required />
          </label>
          <div>
            <span style={{ font: "600 12px/1 var(--font-heading)", letterSpacing: ".08em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
              Products in this set (pick 2+)
            </span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(220px,1fr))", gap: 6, marginTop: 10 }}>
              {products.map((p) => (
                <label key={p.id} className="radio" style={{ gap: 8, fontSize: 13 }}>
                  <input type="checkbox" checked={editing.itemIds.includes(p.id)} onChange={() => toggleItem(p.id)} style={{ position: "static", width: "auto", height: "auto", opacity: 1, pointerEvents: "auto", accentColor: "var(--color-accent)" }} />
                  {p.nameEn} <span style={{ opacity: 0.5 }}>· {money(p.price, "en")}</span>
                </label>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 42, paddingInline: 22 }}>{isNew ? "Create bundle" : "Save changes"}</button>
            <button type="button" className="btn btn-secondary" onClick={cancel} disabled={busy} style={{ height: 42 }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 18 }}>
          {bundles.map((b) => {
            const orig = b.items.reduce((a, it) => a + it.product.price, 0);
            return (
              <div key={b.id} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 8 }}>
                <BlueprintCorners />
                <h3 style={{ margin: 0, fontSize: 18, textTransform: "uppercase" }}>{b.nameEn}</h3>
                <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{b.items.map((it) => it.product.nameEn).join(" · ")}</span>
                <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 4 }}>
                  <span style={{ font: "600 20px/1 var(--font-heading)" }}>{money(b.price, "en")}</span>
                  <span style={{ fontSize: 13, textDecoration: "line-through", opacity: 0.5 }}>{money(orig, "en")}</span>
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                  <button type="button" className="btn btn-secondary" style={{ height: 34 }} onClick={() => startEdit(b)}>Edit</button>
                  <button type="button" className="btn btn-ghost" style={{ color: "#c0392b" }} onClick={() => remove(b)}>Delete</button>
                </div>
              </div>
            );
          })}
          {bundles.length === 0 && <p style={{ color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No bundles yet.</p>}
        </div>
      )}
    </div>
  );
}
