"use client";

import { useState } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";
import { CategoryIcon } from "@/lib/icons";
import { CATEGORY_ICONS } from "@/lib/admin-content";
import type { CategoryDTO } from "@/lib/types";

export interface AdminCategory extends CategoryDTO {
  productCount: number;
}

interface Draft {
  id: string;
  nameUa: string;
  nameEn: string;
  icon: string;
  order: string;
}

function emptyDraft(nextOrder: number): Draft {
  return { id: "", nameUa: "", nameEn: "", icon: "flush", order: String(nextOrder) };
}

function toDraft(c: AdminCategory): Draft {
  return { id: c.id, nameUa: c.nameUa, nameEn: c.nameEn, icon: c.icon, order: String(c.order) };
}

export function CategoriesManager({ initialCategories }: { initialCategories: AdminCategory[] }) {
  const [categories, setCategories] = useState(initialCategories);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const gridTwo = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 } as const;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(isNew ? "/api/admin/categories" : `/api/admin/categories/${editing.id}`, {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...editing, order: Number(editing.order) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save the category.");
        return;
      }
      setCategories((prev) =>
        [...prev.filter((c) => c.id !== data.category.id), data.category].sort((a, b) => a.order - b.order)
      );
      setEditing(null);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (c: AdminCategory) => {
    if (!confirm(`Delete category "${c.nameEn}"?`)) return;
    setError(null);
    const res = await fetch(`/api/admin/categories/${c.id}`, { method: "DELETE" });
    const data = await res.json();
    if (res.ok) setCategories((prev) => prev.filter((x) => x.id !== c.id));
    else setError(data.error ?? "Could not delete the category.");
  };

  const nextOrder = categories.length ? Math.max(...categories.map((c) => c.order)) + 1 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Categories</h1>
        {!editing && (
          <button type="button" className="btn btn-primary" onClick={() => { setEditing(emptyDraft(nextOrder)); setIsNew(true); setError(null); }} style={{ height: 40 }}>
            + New category
          </button>
        )}
      </div>

      {error && <div style={{ padding: "10px 14px", border: "1px solid #c0392b", color: "#c0392b", fontSize: 14 }}>{error}</div>}

      {editing ? (
        <form onSubmit={save} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 14, maxWidth: 720 }}>
          <BlueprintCorners />
          <h2 style={{ margin: 0, fontSize: 18, textTransform: "uppercase", letterSpacing: ".06em", color: "var(--color-accent)" }}>
            {isNew ? "New category" : editing.nameEn || "Edit category"}
          </h2>
          {isNew && (
            <label className="field">
              <label>Category ID (lowercase, used in the URL)</label>
              <input className="input" value={editing.id} onChange={(e) => setEditing({ ...editing, id: e.target.value })} required placeholder="e.g. accessories" />
            </label>
          )}
          <div style={gridTwo}>
            <label className="field"><label>Name (UA)</label><input className="input" value={editing.nameUa} onChange={(e) => setEditing({ ...editing, nameUa: e.target.value })} required /></label>
            <label className="field"><label>Name (EN)</label><input className="input" value={editing.nameEn} onChange={(e) => setEditing({ ...editing, nameEn: e.target.value })} required /></label>
          </div>
          <label className="field" style={{ maxWidth: 160 }}>
            <label>Sort order</label>
            <input className="input" type="number" min={0} value={editing.order} onChange={(e) => setEditing({ ...editing, order: e.target.value })} />
          </label>
          <div>
            <span style={{ font: "600 12px/1 var(--font-heading)", letterSpacing: ".08em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
              Icon
            </span>
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 10 }}>
              {CATEGORY_ICONS.map((key) => {
                const active = editing.icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setEditing({ ...editing, icon: key })}
                    title={key}
                    aria-label={key}
                    style={{
                      width: 56, height: 56, display: "grid", placeItems: "center", cursor: "pointer",
                      border: "1px solid var(--color-divider)",
                      background: active ? "var(--color-accent)" : "transparent",
                      color: active ? "var(--color-bg)" : "var(--color-text)",
                      boxShadow: active ? "0 0 0 2px var(--color-bg),0 0 0 3px var(--color-accent)" : "none",
                    }}
                  >
                    <CategoryIcon cat={key} size={28} />
                  </button>
                );
              })}
            </div>
          </div>
          <div style={{ display: "flex", gap: 12 }}>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 42, paddingInline: 22 }}>{isNew ? "Create category" : "Save changes"}</button>
            <button type="button" className="btn btn-secondary" onClick={() => { setEditing(null); setError(null); }} disabled={busy} style={{ height: 42 }}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="blueprint" style={{ background: "transparent", overflowX: "auto" }}>
          <BlueprintCorners />
          <table className="table" style={{ margin: 0, minWidth: 640 }}>
            <thead>
              <tr>
                <th style={{ width: 60 }}>Icon</th>
                <th>Name (EN)</th>
                <th>Name (UA)</th>
                <th>ID</th>
                <th style={{ textAlign: "right" }}>Products</th>
                <th style={{ textAlign: "right" }}>Order</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td>
                    <span style={{ display: "grid", placeItems: "center", width: 34, height: 34, border: "1px solid var(--color-divider)", color: "var(--color-accent)" }}>
                      <CategoryIcon cat={c.icon} size={20} />
                    </span>
                  </td>
                  <td style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>{c.nameEn}</td>
                  <td style={{ color: "color-mix(in srgb,var(--color-text) 70%,transparent)" }}>{c.nameUa}</td>
                  <td style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{c.id}</td>
                  <td style={{ textAlign: "right" }}>{c.productCount}</td>
                  <td style={{ textAlign: "right" }}>{c.order}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button type="button" className="btn btn-ghost" onClick={() => { setEditing(toDraft(c)); setIsNew(false); setError(null); }}>Edit</button>
                    <button type="button" className="btn btn-ghost" style={{ color: "#c0392b" }} onClick={() => remove(c)}>Delete</button>
                  </td>
                </tr>
              ))}
              {categories.length === 0 && (
                <tr><td colSpan={7} style={{ color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No categories yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
