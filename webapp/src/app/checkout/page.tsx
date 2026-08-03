"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useLang } from "@/context/lang-context";
import { useCart } from "@/context/cart-context";
import { usePromo } from "@/context/promo-context";
import { useMyOrders } from "@/context/my-orders-context";
import { useCartLines } from "@/hooks/use-cart-lines";
import { money } from "@/lib/money";
import { deliveryCost } from "@/lib/pricing";
import { BlueprintCorners } from "@/components/blueprint-corners";
import type { ShipMethod, PayMethod } from "@/lib/types";

export default function CheckoutPage() {
  const router = useRouter();
  const { lang, t } = useLang();
  const cart = useCart();
  const promo = usePromo();
  const myOrders = useMyOrders();
  const { lines, subtotal } = useCartLines();

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [branch, setBranch] = useState("");
  const [ship, setShip] = useState<ShipMethod>("NP");
  const [pay, setPay] = useState<PayMethod>("CARD");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const discount = promo.code ? Math.round(subtotal * promo.rate) : 0;
  const delivery = deliveryCost(subtotal - discount, subtotal);
  const total = subtotal - discount + delivery;

  const onSubmit = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (lines.length === 0) {
      router.push("/cart");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: lines.map((l) => ({ id: l.product.id, finish: l.line.finish, qty: l.line.qty })),
          name,
          phone,
          email,
          city,
          branch,
          ship,
          pay,
          promoCode: promo.code,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.error === "unavailable_items") {
          setError(lang === "en" ? "Some items in your cart are no longer available. Please review your cart." : "Деякі товари в кошику більше недоступні. Перевірте кошик.");
        } else {
          setError(lang === "en" ? "Could not place the order. Please try again." : "Не вдалося оформити замовлення. Спробуйте ще раз.");
        }
        setSubmitting(false);
        return;
      }
      const orderNo = data.order.no as string;
      myOrders.add(orderNo);
      cart.clear();
      promo.clear();
      router.push(`/checkout/confirmation?no=${orderNo}`);
    } catch {
      setError(lang === "en" ? "Network error. Please try again." : "Помилка мережі. Спробуйте ще раз.");
      setSubmitting(false);
    }
  };

  return (
    <div style={{ padding: "24px 0 12px" }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "color-mix(in srgb,var(--color-text) 55%,transparent)", marginBottom: 14 }}>
        <a href="#" onClick={(e) => { e.preventDefault(); router.push("/cart"); }} style={{ textDecoration: "none", color: "inherit" }}>{t.cart}</a>
        <span>/</span>
        <span style={{ color: "var(--color-text)" }}>{t.checkout}</span>
      </div>
      <h1 style={{ margin: "0 0 24px", fontSize: 34, textTransform: "uppercase" }}>{t.checkout}</h1>
      <div className="gb-two" style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 28, alignItems: "start" }}>
        <form onSubmit={onSubmit} style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          <div className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
            <BlueprintCorners />
            <span style={{ font: "600 13px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "var(--color-accent)" }}>01 · {t.contact}</span>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="field"><label>{t.name}</label><input className="input" required value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label className="field"><label>{t.phone}</label><input className="input" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+380" /></label>
            </div>
            <label className="field"><label>{t.email}</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          </div>
          <div className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 14 }}>
            <BlueprintCorners />
            <span style={{ font: "600 13px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "var(--color-accent)" }}>02 · {t.deliveryW}</span>
            <div className="seg" role="group" style={{ width: "100%" }}>
              <label className="seg-opt" style={{ flex: 1, justifyContent: "center" }}><input type="radio" name="gb-ship" checked={ship === "NP"} onChange={() => setShip("NP")} />{t.shipNP}</label>
              <label className="seg-opt" style={{ flex: 1, justifyContent: "center" }}><input type="radio" name="gb-ship" checked={ship === "COURIER"} onChange={() => setShip("COURIER")} />{t.shipCourier}</label>
              <label className="seg-opt" style={{ flex: 1, justifyContent: "center" }}><input type="radio" name="gb-ship" checked={ship === "PICKUP"} onChange={() => setShip("PICKUP")} />{t.shipPickup}</label>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label className="field"><label>{t.city}</label><input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Київ" /></label>
              <label className="field"><label>{t.branch}</label><input className="input" value={branch} onChange={(e) => setBranch(e.target.value)} /></label>
            </div>
          </div>
          <div className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            <BlueprintCorners />
            <span style={{ font: "600 13px/1 var(--font-heading)", letterSpacing: ".1em", textTransform: "uppercase", color: "var(--color-accent)" }}>03 · {t.payment}</span>
            <label className="radio" style={{ padding: "6px 0" }}><input type="radio" name="gb-pay" checked={pay === "CARD"} onChange={() => setPay("CARD")} /><span className="dot" />{t.payCard}</label>
            <label className="radio" style={{ padding: "6px 0" }}><input type="radio" name="gb-pay" checked={pay === "CASH"} onChange={() => setPay("CASH")} /><span className="dot" />{t.payCash}</label>
          </div>
        </form>
        <div className="blueprint" style={{ background: "transparent", padding: 22, display: "flex", flexDirection: "column", gap: 12, position: "sticky", top: 88 }}>
          <BlueprintCorners />
          <span style={{ font: "600 12px/1 var(--font-heading)", letterSpacing: ".12em", textTransform: "uppercase", color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>{t.summary}</span>
          {lines.map(({ key, product, line, lineTotal }) => (
            <div key={key} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13 }}>
              <span style={{ color: "color-mix(in srgb,var(--color-text) 72%,transparent)" }}>
                {(lang === "en" ? product.nameEn : product.nameUa)} × {line.qty}
              </span>
              <span style={{ whiteSpace: "nowrap" }}>{money(lineTotal, lang)}</span>
            </div>
          ))}
          <div style={{ height: 1, background: "var(--color-divider)", margin: "4px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
            <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{t.subtotal}</span>
            <span>{money(subtotal, lang)}</span>
          </div>
          {discount > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--color-accent)" }}>
              <span>{t.discountW} · {promo.code}</span>
              <span>−{money(discount, lang)}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
            <span style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{t.deliveryW}</span>
            <span>{delivery === 0 ? t.free : money(delivery, lang)}</span>
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
            <input className="input" value={promo.input} onChange={(e) => promo.setInput(e.target.value)} placeholder={t.promoPh} aria-label={t.promoW} style={{ flex: 1, minWidth: 0, height: 38 }} />
            <button type="button" className="btn btn-secondary" onClick={() => promo.apply()} style={{ height: 38 }}>{t.applyW}</button>
          </div>
          {promo.error && <span style={{ fontSize: 12, color: "#c0392b" }}>{t.promoErr}</span>}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 4 }}>
            <span style={{ font: "600 16px/1 var(--font-heading)", textTransform: "uppercase" }}>{t.total}</span>
            <span style={{ font: "600 26px/1 var(--font-heading)" }}>{money(total, lang)}</span>
          </div>
          {error && <span style={{ fontSize: 13, color: "#c0392b" }}>{error}</span>}
          <button type="button" className="btn btn-primary btn-block" disabled={submitting} onClick={onSubmit} style={{ height: 46, marginTop: 6 }}>
            {t.placeOrder}
          </button>
          <span style={{ fontSize: 11, color: "color-mix(in srgb,var(--color-text) 50%,transparent)", textAlign: "center" }}>{t.demoNote}</span>
        </div>
      </div>
    </div>
  );
}
