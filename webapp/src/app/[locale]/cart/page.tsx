import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { readCart } from "@/lib/cart/cookie";
import { resolveCart } from "@/lib/cart/lines";
import { CartTable, DroppedNotice, IndicativeNotice } from "@/components/cart-view";
import { dictionary, isLocale, localePath, type Locale } from "@/lib/locale";
import { MarketingEvent } from "@/components/marketing";
import { cartItems, uah } from "@/lib/marketing/events";

export const dynamic = "force-dynamic";

/**
 * The cart. Server-rendered from the cookie, like everything else here.
 *
 * Not in the index: a cart is personal to one browser, has nothing a searcher
 * could want, and would be a different page for every visitor. It is also
 * absent from the sitemap for the same reason.
 */

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await props.params;
  if (!isLocale(locale)) return {};
  return { title: dictionary(locale).cart, robots: { index: false, follow: true } };
}

export default async function CartPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);

  const cart = await resolveCart(await readCart(), l);

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: "40px 24px" }}>
      <h1 style={{ font: "600 30px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 20 }}>
        {t.cart}
      </h1>

      <DroppedNotice dropped={cart.dropped} locale={l} />

      {cart.lines.length === 0 ? (
        <div className="blueprint" style={{ padding: "28px 24px" }}>
          <p style={{ fontSize: 17, fontWeight: 600, marginBottom: 6 }}>{t.cartEmpty}</p>
          <p style={{ fontSize: 14, marginBottom: 16 }}>{t.cartEmptyHint}</p>
          <Link href={localePath(l, "catalog")} className="btn" style={{ padding: "9px 18px" }}>
            {t.continueShopping}
          </Link>
        </div>
      ) : (
        <>
          <MarketingEvent
            event={{
              path: localePath(l, "cart"),
              name: "view_cart",
              items: cartItems(cart.lines),
              value: uah(cart.totalUah),
            }}
          />
          <CartTable cart={cart} locale={l} />
          <IndicativeNotice locale={l} />
          <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
            <Link href={localePath(l, "request")} className="btn" style={{ padding: "10px 20px" }}>
              {t.proceedToRequest}
            </Link>
            <Link href={localePath(l, "catalog")} className="btn-ghost" style={{ padding: "10px 20px" }}>
              {t.continueShopping}
            </Link>
          </div>
        </>
      )}
    </main>
  );
}
