"use client";

import { useEffect, useState } from "react";
import { BlueprintCorners } from "@/components/blueprint-corners";

interface AdminReview {
  id: number;
  productId: string;
  productName: string;
  author: string;
  rating: number;
  text: string;
  createdAt: string;
}

export function ReviewsManager() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/admin/reviews")
      .then((r) => r.json())
      .then((data) => setReviews(data.reviews ?? []))
      .finally(() => setLoading(false));
  }, []);

  const remove = async (r: AdminReview) => {
    if (!confirm(`Delete ${r.author}'s review of ${r.productName}?`)) return;
    const res = await fetch(`/api/admin/reviews/${r.id}`, { method: "DELETE" });
    if (res.ok) setReviews((prev) => prev.filter((x) => x.id !== r.id));
  };

  if (loading) return <p style={{ color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>Loading…</p>;

  if (reviews.length === 0) {
    return (
      <div className="blueprint" style={{ background: "transparent", padding: 40, textAlign: "center" }}>
        <BlueprintCorners />
        <p style={{ margin: 0, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No reviews yet.</p>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {reviews.map((r) => (
        <div key={r.id} className="blueprint" style={{ background: "transparent", padding: 18, display: "flex", gap: 16, alignItems: "flex-start" }}>
          <BlueprintCorners />
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
              <span style={{ font: "600 15px/1 var(--font-heading)" }}>{r.author}</span>
              <span style={{ fontSize: 14, letterSpacing: 1 }}>
                <span style={{ color: "var(--color-accent)" }}>{"★★★★★".slice(0, r.rating)}</span>
                <span style={{ color: "color-mix(in srgb,var(--color-text) 22%,transparent)" }}>{"★★★★★".slice(r.rating)}</span>
              </span>
              <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 50%,transparent)" }}>
                on <strong>{r.productName}</strong> · {new Date(r.createdAt).toLocaleDateString("en-GB")}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "color-mix(in srgb,var(--color-text) 78%,transparent)" }}>{r.text}</p>
          </div>
          <button type="button" className="btn btn-ghost" style={{ color: "#c0392b", flex: "none" }} onClick={() => remove(r)}>
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}
