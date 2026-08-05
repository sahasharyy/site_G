"use client";

import { useState } from "react";
import { useLang } from "@/context/lang-context";
import { useToast } from "@/context/toast-context";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { ProductDTO, ReviewDTO } from "@/lib/types";

export function ReviewsSection({ product }: { product: ProductDTO }) {
  const { lang, t } = useLang();
  const toast = useToast();
  const [reviews, setReviews] = useState<ReviewDTO[]>(product.reviews);
  const [open, setOpen] = useState(false);
  const [author, setAuthor] = useState("");
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/products/${product.id}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ author, rating, text }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? (lang === "en" ? "Could not submit your review." : "Не вдалося надіслати відгук."));
        return;
      }
      setReviews((prev) => [data.review, ...prev]);
      setAuthor("");
      setText("");
      setRating(5);
      setOpen(false);
      toast.show(lang === "en" ? "Thanks for your review!" : "Дякуємо за відгук!");
    } finally {
      setBusy(false);
    }
  };

  const yourReviewLabel = lang === "en" ? "Your review" : "Ваш відгук";
  const ratingLabel = lang === "en" ? "Rating" : "Оцінка";
  const submitLabel = lang === "en" ? "Submit review" : "Надіслати відгук";
  const cancelLabel = lang === "en" ? "Cancel" : "Скасувати";

  return (
    <section style={{ margin: "48px 0 0" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 16, marginBottom: 18, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontSize: 24, textTransform: "uppercase" }}>{t.reviewsW}</h2>
        {!open && (
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)} style={{ height: 38 }}>
            {t.writeReviewW}
          </button>
        )}
      </div>

      {open && (
        <form onSubmit={submit} className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 14, marginBottom: 20, maxWidth: 560 }}>
          <BlueprintCorners />
          <label className="field"><label>{t.name}</label><input className="input" value={author} onChange={(e) => setAuthor(e.target.value)} required maxLength={60} /></label>
          <div className="field">
            <label>{ratingLabel}</label>
            <div style={{ display: "flex", gap: 4 }} onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => {
                const filled = (hover || rating) >= n;
                return (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setRating(n)}
                    onMouseEnter={() => setHover(n)}
                    aria-label={`${n} star${n > 1 ? "s" : ""}`}
                    style={{ border: 0, background: "none", padding: 0, cursor: "pointer", fontSize: 26, lineHeight: 1, color: filled ? "var(--color-accent)" : "color-mix(in srgb,var(--color-text) 22%,transparent)" }}
                  >
                    ★
                  </button>
                );
              })}
            </div>
          </div>
          <label className="field"><label>{yourReviewLabel}</label><textarea className="input" value={text} onChange={(e) => setText(e.target.value)} required maxLength={1000} /></label>
          {error && <span style={{ fontSize: 13, color: "#c0392b" }}>{error}</span>}
          <div style={{ display: "flex", gap: 10 }}>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ height: 42, paddingInline: 22 }}>{submitLabel}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setOpen(false); setError(null); }} disabled={busy}>{cancelLabel}</button>
          </div>
        </form>
      )}

      {reviews.length > 0 ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 16 }}>
          {reviews.map((rv) => (
            <div key={rv.id} className="blueprint" style={{ background: "transparent", padding: 20, display: "flex", flexDirection: "column", gap: 8 }}>
              <BlueprintCorners />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ font: "600 15px/1 var(--font-heading)" }}>{rv.author}</span>
                <span style={{ fontSize: 14, letterSpacing: 1 }}>
                  <span style={{ color: "var(--color-accent)" }}>{"★★★★★".slice(0, rv.rating)}</span>
                  <span style={{ color: "color-mix(in srgb,var(--color-text) 22%,transparent)" }}>{"★★★★★".slice(rv.rating)}</span>
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "color-mix(in srgb,var(--color-text) 75%,transparent)" }}>
                {lang === "en" ? rv.textEn : rv.textUa}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <div className="blueprint" style={{ background: "transparent", padding: 28, textAlign: "center" }}>
          <BlueprintCorners />
          <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{t.noReviewsW}</p>
        </div>
      )}
    </section>
  );
}
