"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BlueprintCorners } from "@/components/blueprint-corners";
import { LOW_STOCK_THRESHOLD } from "@/lib/pricing";
import type { CategoryDTO, ProductDTO } from "@/lib/types";

interface SpecRow {
  key: string;
  valueUa: string;
  valueEn: string;
}
interface FinishRow {
  labelUa: string;
  labelEn: string;
  swatch: string;
}

const SPEC_KEYS = ["material", "color", "size", "mount", "warranty"];

export function ProductForm({
  categories,
  product,
  allProducts,
}: {
  categories: CategoryDTO[];
  product?: ProductDTO;
  allProducts: ProductDTO[];
}) {
  const router = useRouter();
  const isEdit = !!product;

  const [id, setId] = useState(product?.id ?? "");
  const [categoryId, setCategoryId] = useState(product?.categoryId ?? categories[0]?.id ?? "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [nameUa, setNameUa] = useState(product?.nameUa ?? "");
  const [nameEn, setNameEn] = useState(product?.nameEn ?? "");
  const [lineUa, setLineUa] = useState(product?.lineUa ?? "");
  const [lineEn, setLineEn] = useState(product?.lineEn ?? "");
  const [descUa, setDescUa] = useState(product?.descUa ?? "");
  const [descEn, setDescEn] = useState(product?.descEn ?? "");
  const [price, setPrice] = useState(String(product?.price ?? ""));
  const [saleRate, setSaleRate] = useState(product?.saleRate != null ? String(product.saleRate) : "");
  const [popularity, setPopularity] = useState(String(product?.popularity ?? 50));
  const [badge, setBadge] = useState(product?.badge ?? "");
  const [unit, setUnit] = useState(product?.unit ?? "");
  const [stockQty, setStockQty] = useState(String(product?.stockQty ?? 0));
  const [preorder, setPreorder] = useState(product?.preorder ?? false);
  const [warrantyEligible, setWarrantyEligible] = useState(product?.warrantyEligible ?? false);
  const [specs, setSpecs] = useState<SpecRow[]>(
    product?.specs.map((s) => ({ key: s.key, valueUa: s.valueUa, valueEn: s.valueEn })) ?? []
  );
  const [finishes, setFinishes] = useState<FinishRow[]>(
    product?.finishes.map((f) => ({ labelUa: f.labelUa, labelEn: f.labelEn, swatch: f.swatch })) ?? []
  );
  const [relatedIds, setRelatedIds] = useState<string[]>(product?.relatedIds ?? []);

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Image state (edit mode only — the product must exist to attach an image).
  const [hasImage, setHasImage] = useState(product?.hasImage ?? false);
  const [imageVersion, setImageVersion] = useState<number | null>(product?.imageVersion ?? null);
  const [imageBusy, setImageBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const uploadImage = async (file: File) => {
    if (!isEdit) return;
    setImageBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/admin/products/${product!.id}/image`, { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not upload the image.");
        return;
      }
      setHasImage(true);
      setImageVersion(data.version ?? Date.now());
      router.refresh();
    } finally {
      setImageBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const removeImage = async () => {
    if (!isEdit) return;
    setImageBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${product!.id}/image`, { method: "DELETE" });
      if (res.ok) {
        setHasImage(false);
        setImageVersion(null);
        router.refresh();
      }
    } finally {
      setImageBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const payload = {
      id,
      categoryId,
      sku,
      nameUa,
      nameEn,
      lineUa,
      lineEn,
      descUa,
      descEn,
      price: Number(price),
      saleRate: saleRate === "" ? null : Number(saleRate),
      popularity: Number(popularity),
      badge: badge || null,
      unit: unit || null,
      stockQty: Number(stockQty),
      preorder,
      warrantyEligible,
      specs,
      finishes,
      relatedIds,
    };
    try {
      const res = await fetch(isEdit ? `/api/admin/products/${product!.id}` : "/api/admin/products", {
        method: isEdit ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not save the product.");
        setSaving(false);
        return;
      }
      router.push("/admin/products");
      router.refresh();
    } catch {
      setError("Network error.");
      setSaving(false);
    }
  };

  const del = async () => {
    if (!isEdit) return;
    if (!confirm(`Delete "${nameEn}"? This cannot be undone.`)) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/products/${product!.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not delete the product.");
        setSaving(false);
        return;
      }
      router.push("/admin/products");
      router.refresh();
    } catch {
      setError("Network error.");
      setSaving(false);
    }
  };

  const gridTwo = { display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 } as const;

  return (
    <form onSubmit={save} style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 820 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 28, textTransform: "uppercase" }}>{isEdit ? nameEn || "Edit product" : "New product"}</h1>
        <button type="button" className="btn btn-ghost" onClick={() => router.push("/admin/products")}>
          ← Back
        </button>
      </div>

      {error && (
        <div style={{ padding: "10px 14px", border: "1px solid #c0392b", color: "#c0392b", fontSize: 14 }}>{error}</div>
      )}

      <section className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <BlueprintCorners />
        <h2 style={{ margin: 0, fontSize: 16, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--color-accent)" }}>Basics</h2>
        <div style={gridTwo}>
          <label className="field">
            <label>Product ID {isEdit ? "(read-only)" : "(lowercase, unique)"}</label>
            <input className="input" value={id} onChange={(e) => setId(e.target.value)} disabled={isEdit} required placeholder="e.g. sigma70" />
          </label>
          <label className="field">
            <label>Category</label>
            <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.nameEn}</option>
              ))}
            </select>
          </label>
        </div>
        <div style={gridTwo}>
          <label className="field"><label>SKU</label><input className="input" value={sku} onChange={(e) => setSku(e.target.value)} required /></label>
          <label className="field"><label>Popularity (0–100)</label><input className="input" type="number" min={0} max={100} value={popularity} onChange={(e) => setPopularity(e.target.value)} /></label>
        </div>
        <div style={gridTwo}>
          <label className="field"><label>Name (UA)</label><input className="input" value={nameUa} onChange={(e) => setNameUa(e.target.value)} required /></label>
          <label className="field"><label>Name (EN)</label><input className="input" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required /></label>
        </div>
        <div style={gridTwo}>
          <label className="field"><label>Tagline (UA)</label><input className="input" value={lineUa} onChange={(e) => setLineUa(e.target.value)} /></label>
          <label className="field"><label>Tagline (EN)</label><input className="input" value={lineEn} onChange={(e) => setLineEn(e.target.value)} /></label>
        </div>
        <div style={gridTwo}>
          <label className="field"><label>Description (UA)</label><textarea className="input" value={descUa} onChange={(e) => setDescUa(e.target.value)} /></label>
          <label className="field"><label>Description (EN)</label><textarea className="input" value={descEn} onChange={(e) => setDescEn(e.target.value)} /></label>
        </div>
      </section>

      <section className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <BlueprintCorners />
        <h2 style={{ margin: 0, fontSize: 16, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--color-accent)" }}>Photo</h2>
        {isEdit ? (
          <div style={{ display: "flex", gap: 18, alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ position: "relative", overflow: "hidden", width: 140, height: 140, flex: "none", display: "grid", placeItems: "center", border: "1px solid var(--color-divider)", backgroundColor: "var(--color-surface)", color: "color-mix(in srgb,var(--color-text) 40%,transparent)" }}>
              {hasImage ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/images/${product!.id}?v=${imageVersion ?? ""}`} alt={nameEn} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
              ) : (
                <span style={{ fontSize: 12 }}>No photo</span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ margin: 0, fontSize: 13, color: "color-mix(in srgb,var(--color-text) 65%,transparent)", maxWidth: "40ch" }}>
                JPEG, PNG or WebP, up to 3 MB. Replaces the blueprint placeholder across the storefront.
              </p>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={imageBusy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadImage(f);
                }}
                style={{ fontSize: 13 }}
              />
              {hasImage && (
                <button type="button" className="btn btn-secondary" onClick={removeImage} disabled={imageBusy} style={{ alignSelf: "flex-start", color: "#c0392b", borderColor: "#c0392b" }}>
                  Remove photo
                </button>
              )}
            </div>
          </div>
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>
            Create the product first, then reopen it to upload a photo.
          </p>
        )}
      </section>

      <section className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
        <BlueprintCorners />
        <h2 style={{ margin: 0, fontSize: 16, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--color-accent)" }}>Pricing & stock</h2>
        <div style={gridTwo}>
          <label className="field"><label>Price (₴)</label><input className="input" type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} required /></label>
          <label className="field"><label>Sale rate (0–1, optional)</label><input className="input" type="number" step="0.01" min={0} max={0.99} value={saleRate} onChange={(e) => setSaleRate(e.target.value)} placeholder="e.g. 0.15" /></label>
        </div>
        <div style={gridTwo}>
          <label className="field">
            <label>Badge</label>
            <select className="input" value={badge} onChange={(e) => setBadge(e.target.value)}>
              <option value="">None</option>
              <option value="new">New</option>
              <option value="sale">Promo</option>
            </select>
          </label>
          <label className="field">
            <label>Unit</label>
            <select className="input" value={unit} onChange={(e) => setUnit(e.target.value)}>
              <option value="">Per item</option>
              <option value="perM">Per metre</option>
            </select>
          </label>
        </div>
        <div style={gridTwo}>
          <label className="field">
            <label>Stock quantity (units on hand)</label>
            <input
              className="input"
              type="number"
              min={0}
              value={stockQty}
              onChange={(e) => setStockQty(e.target.value)}
              disabled={preorder}
            />
          </label>
          <label className="radio" style={{ alignSelf: "end", paddingBottom: 8 }}>
            <input type="checkbox" checked={preorder} onChange={(e) => setPreorder(e.target.checked)} style={{ position: "static", width: "auto", height: "auto", opacity: 1, pointerEvents: "auto", accentColor: "var(--color-accent)" }} />
            Pre-order (sell without stock)
          </label>
        </div>
        <p style={{ margin: 0, fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
          The storefront badge is derived: 0 → out of stock, 1–{LOW_STOCK_THRESHOLD} → “only N left”, above
          that → in stock. Purchases decrement this count automatically.
        </p>
        <label className="radio" style={{ marginTop: 4 }}>
          <input type="checkbox" checked={warrantyEligible} onChange={(e) => setWarrantyEligible(e.target.checked)} style={{ position: "static", width: "auto", height: "auto", opacity: 1, pointerEvents: "auto", accentColor: "var(--color-accent)" }} />
          Eligible for lifetime warranty registration
        </label>
      </section>

      <section className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <BlueprintCorners />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 16, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--color-accent)" }}>Specifications</h2>
          <button type="button" className="btn btn-secondary" onClick={() => setSpecs([...specs, { key: "material", valueUa: "", valueEn: "" }])}>+ Add spec</button>
        </div>
        {specs.map((s, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "160px 1fr 1fr 36px", gap: 10, alignItems: "end" }}>
            <label className="field" style={{ margin: 0 }}>
              <label>Key</label>
              <select className="input" value={s.key} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))}>
                {SPEC_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <label className="field" style={{ margin: 0 }}><label>Value (UA)</label><input className="input" value={s.valueUa} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, valueUa: e.target.value } : x)))} /></label>
            <label className="field" style={{ margin: 0 }}><label>Value (EN)</label><input className="input" value={s.valueEn} onChange={(e) => setSpecs(specs.map((x, j) => (j === i ? { ...x, valueEn: e.target.value } : x)))} /></label>
            <button type="button" className="btn btn-secondary btn-icon" onClick={() => setSpecs(specs.filter((_, j) => j !== i))} aria-label="remove spec">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        ))}
      </section>

      <section className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <BlueprintCorners />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <h2 style={{ margin: 0, fontSize: 16, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--color-accent)" }}>Finishes / colours</h2>
          <button type="button" className="btn btn-secondary" onClick={() => setFinishes([...finishes, { labelUa: "", labelEn: "", swatch: "#cccccc" }])}>+ Add finish</button>
        </div>
        {finishes.length === 0 && <p style={{ margin: 0, fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No finishes — the product will show a single default finish.</p>}
        {finishes.map((f, i) => (
          <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 40px 36px", gap: 10, alignItems: "end" }}>
            <label className="field" style={{ margin: 0 }}><label>Label (UA)</label><input className="input" value={f.labelUa} onChange={(e) => setFinishes(finishes.map((x, j) => (j === i ? { ...x, labelUa: e.target.value } : x)))} /></label>
            <label className="field" style={{ margin: 0 }}><label>Label (EN)</label><input className="input" value={f.labelEn} onChange={(e) => setFinishes(finishes.map((x, j) => (j === i ? { ...x, labelEn: e.target.value } : x)))} /></label>
            <label className="field" style={{ margin: 0 }}><label>Swatch (CSS)</label><input className="input" value={f.swatch} onChange={(e) => setFinishes(finishes.map((x, j) => (j === i ? { ...x, swatch: e.target.value } : x)))} /></label>
            <div style={{ width: 40, height: 40, border: "1px solid var(--color-divider)", background: f.swatch }} aria-hidden />
            <button type="button" className="btn btn-secondary btn-icon" onClick={() => setFinishes(finishes.filter((_, j) => j !== i))} aria-label="remove finish">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        ))}
      </section>

      <section className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <BlueprintCorners />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 16, textTransform: "uppercase", letterSpacing: ".08em", color: "var(--color-accent)" }}>Linked products</h2>
          {relatedIds.length > 0 && (
            <button type="button" className="btn btn-ghost" onClick={() => setRelatedIds([])}>Clear all</button>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13, color: "color-mix(in srgb,var(--color-text) 65%,transparent)", maxWidth: "62ch" }}>
          Shown in the “Related products” row on this product’s page, in the order picked.
          Leave empty to fall back to automatic suggestions from the same category.
          {relatedIds.length > 0 && <> Currently <strong>{relatedIds.length}</strong> linked.</>}
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(230px,1fr))", gap: 6 }}>
          {allProducts
            .filter((op) => op.id !== product?.id)
            .map((op) => {
              const checked = relatedIds.includes(op.id);
              const position = relatedIds.indexOf(op.id) + 1;
              return (
                <label key={op.id} className="radio" style={{ gap: 8, fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setRelatedIds((prev) => (prev.includes(op.id) ? prev.filter((x) => x !== op.id) : [...prev, op.id]))
                    }
                    style={{ position: "static", width: "auto", height: "auto", opacity: 1, pointerEvents: "auto", accentColor: "var(--color-accent)" }}
                  />
                  {checked && <span style={{ color: "var(--color-accent)", fontWeight: 600 }}>{position}.</span>}
                  {op.nameEn}
                </label>
              );
            })}
        </div>
      </section>

      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <button type="submit" className="btn btn-primary" disabled={saving} style={{ height: 44, paddingInline: 26 }}>
          {isEdit ? "Save changes" : "Create product"}
        </button>
        {isEdit && (
          <button type="button" className="btn btn-secondary" onClick={del} disabled={saving} style={{ height: 44, color: "#c0392b", borderColor: "#c0392b" }}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
