import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { readCart } from "@/lib/cart/cookie";
import { resolveCart } from "@/lib/cart/lines";
import { readFlash } from "@/lib/cart/flash";
import { RequestForm, IndicativeNotice } from "@/components/cart-view";
import { countPositions, dictionary, isLocale, localePath, type Locale } from "@/lib/locale";
import { MarketingEvent } from "@/components/marketing";
import { cartItems, uah } from "@/lib/marketing/events";

export const dynamic = "force-dynamic";

/**
 * The request form.
 *
 * The site takes no payment and issues no invoice — this form ends with a
 * manager reading a request and picking up the phone, which the intro says in
 * as many words so nobody arrives expecting a checkout.
 */

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await props.params;
  if (!isLocale(locale)) return {};
  return { title: dictionary(locale).requestTitle, robots: { index: false, follow: true } };
}

export default async function RequestPage(props: { params: Promise<{ locale: string }> }) {
  const { locale } = await props.params;
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);

  // Read once — the proxy has already removed the cookie — so a failed
  // submission shows its errors on the way back and not again on the next visit.
  const flash = await readFlash();
  const cart = await resolveCart(await readCart(), l);

  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "40px 24px" }}>
      <h1 style={{ font: "600 30px/1.1 var(--font-heading)", letterSpacing: ".02em", marginBottom: 12 }}>
        {t.requestTitle}
      </h1>
      <p style={{ fontSize: 14, lineHeight: 1.6, marginBottom: 24 }}>{t.requestIntro}</p>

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
              path: localePath(l, "request"),
              name: "begin_checkout",
              items: cartItems(cart.lines),
              value: uah(cart.totalUah),
            }}
          />
          <div className="blueprint" style={{ padding: "14px 16px", marginBottom: 24, fontSize: 14 }}>
            <strong>
              {countPositions(cart.lines.length, l)}
            </strong>{" "}
            — {t.cartTotal}:{" "}
            <strong>
              {Number(cart.totalUah).toLocaleString(l === "en" ? "en-US" : "uk-UA", {
                maximumFractionDigits: 0,
              })}{" "}
              ₴
            </strong>
            <div style={{ marginTop: 6 }}>
              <Link href={localePath(l, "cart")} style={{ color: "var(--color-accent)", fontSize: 13 }}>
                {t.cart}
              </Link>
            </div>
            <IndicativeNotice locale={l} />
          </div>

          <RequestForm locale={l} errors={flash?.errors ?? {}} values={flash?.values ?? {}} />
        </>
      )}
    </main>
  );
}
