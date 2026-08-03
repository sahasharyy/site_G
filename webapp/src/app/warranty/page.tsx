"use client";

import { useState } from "react";
import { useLang } from "@/context/lang-context";
import { useCatalog } from "@/context/catalog-context";
import { pname } from "@/lib/pricing";
import { BlueprintCorners } from "@/components/blueprint-corners";

export default function WarrantyPage() {
  const { lang, t } = useLang();
  const { products } = useCatalog();

  const eligible = products.filter((p) => p.warrantyEligible);

  const [product, setProduct] = useState("");
  const [serial, setSerial] = useState("");
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [dealer, setDealer] = useState("");
  const [regNo, setRegNo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/warranty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productLabel: product, serial, purchaseDate: date, name, email, dealer }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(lang === "en" ? "Could not register. Check the fields and try again." : "Не вдалося зареєструвати. Перевірте поля та спробуйте ще раз.");
        setSubmitting(false);
        return;
      }
      setRegNo(data.no);
    } catch {
      setError(lang === "en" ? "Network error." : "Помилка мережі.");
      setSubmitting(false);
    }
  };

  const registerAnother = () => {
    setRegNo(null);
    setProduct("");
    setSerial("");
    setDate("");
    setName("");
    setEmail("");
    setDealer("");
    setSubmitting(false);
  };

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <h1 style={{ margin: "0 0 18px", fontSize: 34, textTransform: "uppercase" }}>{t.warrantyW}</h1>
      {regNo === null ? (
        <>
          <p style={{ maxWidth: "60ch", margin: "0 0 22px", fontSize: 15, color: "color-mix(in srgb,var(--color-text) 68%,transparent)" }}>{t.warrantyIntro}</p>
          <form onSubmit={submit} className="blueprint" style={{ background: "transparent", padding: 24, maxWidth: 640, display: "flex", flexDirection: "column", gap: 16 }}>
            <BlueprintCorners />
            <label className="field">
              <label>{t.wProduct}</label>
              <select className="input" value={product} onChange={(e) => setProduct(e.target.value)} required>
                <option value="">{t.chooseW}</option>
                {eligible.map((p) => (
                  <option key={p.id} value={`${pname(p, lang)} · ${p.sku}`}>
                    {pname(p, lang)} · {p.sku}
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="field"><label>{t.wSerial}</label><input className="input" value={serial} onChange={(e) => setSerial(e.target.value)} required /></label>
              <label className="field"><label>{t.wDate}</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="field"><label>{t.name}</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} required /></label>
              <label className="field"><label>{t.email}</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
            </div>
            <label className="field"><label>{t.wDealer}</label><input className="input" value={dealer} onChange={(e) => setDealer(e.target.value)} /></label>
            {error && <span style={{ fontSize: 13, color: "#c0392b" }}>{error}</span>}
            <button type="submit" className="btn btn-primary" disabled={submitting} style={{ height: 46, alignSelf: "flex-start", paddingInline: 24 }}>{t.registerW}</button>
          </form>
        </>
      ) : (
        <div className="blueprint" style={{ background: "transparent", maxWidth: 560, padding: 40, display: "flex", flexDirection: "column", alignItems: "center", gap: 14, textAlign: "center" }}>
          <BlueprintCorners />
          <div style={{ width: 60, height: 60, display: "grid", placeItems: "center", border: "1px solid var(--color-accent)", color: "var(--color-accent)" }}>
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
          </div>
          <h2 style={{ margin: "6px 0 0", fontSize: 28, textTransform: "uppercase" }}>{t.warrantyDone}</h2>
          <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 70%,transparent)", maxWidth: "42ch" }}>{t.warrantySub}</p>
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 11, letterSpacing: ".1em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.warrantyNoW}</span>
            <span style={{ font: "600 22px/1 var(--font-heading)", color: "var(--color-accent)" }}>{regNo}</span>
          </div>
          <button type="button" className="btn btn-secondary" onClick={registerAnother} style={{ marginTop: 6 }}>{t.registerAnotherW}</button>
        </div>
      )}
    </div>
  );
}
