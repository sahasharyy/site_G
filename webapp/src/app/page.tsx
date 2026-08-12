"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCatalog } from "@/context/catalog-context";
import { useRecent } from "@/context/recent-context";
import { CategoryIcon } from "@/lib/icons";
import { plur } from "@/lib/i18n";
import { ProductCard } from "@/components/product-card";
import { BlueprintCorners } from "@/components/blueprint-corners";

const FEATURED_IDS = ["sigma30", "duofix112", "aqualba", "cleanline"];

export default function HomePage() {
  const router = useRouter();
  const { lang, t } = useLang();
  const { products, categories } = useCatalog();
  const recent = useRecent();
  const [query, setQuery] = useState("");

  const runSearch = () => {
    const q = query.trim();
    if (!q) return;
    recent.add(q);
    router.push(`/search?q=${encodeURIComponent(q)}`);
  };

  const featured = FEATURED_IDS.map((id) => products.find((p) => p.id === id)).filter(
    (p): p is NonNullable<typeof p> => !!p
  );

  const trustCells = [
    {
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2 4 5v6c0 5 3.5 8 8 11 4.5-3 8-6 8-11V5z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      ),
      title: lang === "en" ? "Lifetime warranty" : "Довічна гарантія",
      body: lang === "en" ? "On Geberit ceramics after registration." : "На кераміку Geberit після реєстрації.",
    },
    {
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <rect x="1" y="5" width="14" height="12" />
          <path d="M15 8h4l3 3v6h-7z" />
          <circle cx="6" cy="19" r="1.6" />
          <circle cx="18" cy="19" r="1.6" />
        </svg>
      ),
      title: lang === "en" ? "Fast delivery" : "Швидка доставка",
      body: lang === "en" ? "1–3 days across Ukraine, free over ₴5,000." : "1–3 дні по Україні, безкоштовно від 5 000 ₴.",
    },
    {
      icon: (
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2 3 7v5c0 5 3.8 8.5 9 10 5.2-1.5 9-5 9-10V7z" />
        </svg>
      ),
      title: lang === "en" ? "Genuine products" : "Оригінальна продукція",
      body: lang === "en" ? "Official Geberit supply for Ukraine." : "Офіційна поставка Geberit для України.",
    },
  ];

  return (
    <div>
      <section
        className="blueprint gb-two"
        style={{ margin: "28px 0 0", display: "grid", gridTemplateColumns: "1.05fr .95fr", background: "transparent" }}
      >
        <BlueprintCorners />
        <div style={{ padding: "44px 40px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 22 }}>
          <span style={{ font: "600 12px/1 var(--font-heading)", letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent)" }}>
            {t.heroKicker}
          </span>
          <h1 style={{ margin: 0, fontSize: "clamp(38px,4.6vw,60px)", lineHeight: 0.98, textTransform: "uppercase", letterSpacing: ".005em" }}>
            {t.heroTitle}
          </h1>
          <p style={{ margin: 0, maxWidth: "46ch", fontSize: 16, lineHeight: 1.55, color: "color-mix(in srgb,var(--color-text) 72%,transparent)" }}>
            {t.heroSub}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
            style={{ display: "flex", gap: 0, maxWidth: 420, marginTop: 4 }}
          >
            <input
              className="input"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.heroSearch}
              aria-label="Search"
              style={{ height: 44, borderRight: 0 }}
            />
            <button type="submit" className="btn btn-primary" style={{ height: 44, paddingInline: 20 }}>
              {t.find}
            </button>
          </form>
          <div style={{ display: "flex", gap: 22, flexWrap: "wrap", marginTop: 4 }}>
            <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>✓ {t.trust1}</span>
            <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>✓ {t.trust2}</span>
          </div>
        </div>
        <div
          style={{
            position: "relative",
            borderLeft: "1px solid var(--color-divider)",
            minHeight: 340,
            display: "grid",
            placeItems: "center",
            backgroundColor: "var(--color-surface)",
            backgroundImage:
              "repeating-linear-gradient(0deg,transparent 0 31px,rgba(29,31,32,.05) 31px 32px),repeating-linear-gradient(90deg,transparent 0 31px,rgba(29,31,32,.05) 31px 32px)",
          }}
        >
          <svg width="150" height="150" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 2c3 4 5 6.5 5 9.5A5 5 0 0 1 7 11.5C7 8.5 9 6 12 2z" />
          </svg>
          <span style={{ position: "absolute", bottom: 14, right: 16, font: "600 11px/1 var(--font-heading)", letterSpacing: ".1em", color: "color-mix(in srgb,var(--color-text) 45%,transparent)" }}>
            MASTERING WATER · SINCE 1874
          </span>
        </div>
      </section>

      <section style={{ margin: "52px 0 0" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 28, textTransform: "uppercase" }}>{t.catsHeading}</h2>
          <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
            {lang === "en" ? categories.length + " categories" : categories.length + " " + plur(categories.length, "категорія", "категорії", "категорій")}
          </span>
        </div>
        <div className="gb-catgrid" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
          {categories.map((c) => {
            const n = products.filter((p) => p.categoryId === c.id).length;
            return (
              <div
                key={c.id}
                className="blueprint"
                onClick={() => router.push(`/category/${c.id}`)}
                style={{ cursor: "pointer", display: "flex", alignItems: "center", gap: 16, padding: 20, background: "transparent" }}
              >
                <BlueprintCorners />
                <div style={{ width: 56, height: 56, flex: "none", display: "grid", placeItems: "center", border: "1px solid var(--color-divider)" }}>
                  <CategoryIcon cat={c.icon} size={30} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ font: "600 18px/1 var(--font-heading)", textTransform: "uppercase", letterSpacing: ".01em" }}>
                    {lang === "en" ? c.nameEn : c.nameUa}
                  </span>
                  <span style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>
                    {n + " " + (lang === "en" ? "items" : plur(n, "виріб", "вироби", "виробів"))}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section style={{ margin: "52px 0 0" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 20 }}>
          <h2 style={{ margin: 0, fontSize: 28, textTransform: "uppercase" }}>{t.featuredHeading}</h2>
        </div>
        <div className="gb-prodgrid" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 20 }}>
          {featured.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      <section
        style={{
          margin: "52px 0 0",
          position: "relative",
          background: "var(--color-accent-900)",
          color: "var(--color-bg)",
          padding: "44px 40px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 28,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: "60ch" }}>
          <span style={{ font: "600 12px/1 var(--font-heading)", letterSpacing: ".16em", textTransform: "uppercase", color: "var(--color-accent-300)" }}>
            {t.promoKicker}
          </span>
          <h2 style={{ margin: 0, fontSize: 32, textTransform: "uppercase", color: "var(--color-bg)" }}>{t.promoTitle}</h2>
          <p style={{ margin: 0, fontSize: 15, color: "color-mix(in srgb,#fff 78%,transparent)" }}>{t.promoSub}</p>
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => router.push("/bundles")}
          style={{ background: "var(--color-bg)", color: "var(--color-text)", borderColor: "var(--color-bg)", height: 44, paddingInline: 22 }}
        >
          {t.promoCta}
        </button>
      </section>

      <section className="gb-prodgrid" style={{ margin: "44px 0 12px", display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 20 }}>
        {trustCells.map((cell, i) => (
          <div key={i} className="blueprint" style={{ padding: 22, background: "transparent", display: "flex", flexDirection: "column", gap: 8 }}>
            <BlueprintCorners />
            <div style={{ width: 38, height: 38, display: "grid", placeItems: "center", color: "var(--color-accent)" }}>{cell.icon}</div>
            <span style={{ font: "600 17px/1 var(--font-heading)", textTransform: "uppercase", marginTop: 4 }}>{cell.title}</span>
            <span style={{ fontSize: 13, color: "color-mix(in srgb,var(--color-text) 62%,transparent)" }}>{cell.body}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
