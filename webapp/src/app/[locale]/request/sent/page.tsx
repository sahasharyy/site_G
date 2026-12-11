import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { dictionary, isLocale, localePath, type Locale } from "@/lib/locale";
import { isRequestNumber } from "@/lib/cart/request-form";

export const dynamic = "force-dynamic";

/**
 * Confirmation.
 *
 * The request number is in the URL, and nothing else is: the page shows no
 * name, phone or address, so the address a customer might paste to a colleague
 * carries no personal data. The number is random rather than sequential, so it
 * also says nothing about how many requests the company receives.
 */

export async function generateMetadata(props: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await props.params;
  if (!isLocale(locale)) return {};
  return { title: dictionary(locale).requestSent, robots: { index: false, follow: true } };
}

export default async function RequestSentPage(props: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ locale }, params] = await Promise.all([props.params, props.searchParams]);
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const t = dictionary(l);

  const raw = params.no;
  const candidate = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : undefined;
  // Only a number of our own format is shown; any other text in the URL was
  // written by whoever made the link, and is dropped.
  const no = isRequestNumber(candidate) ? candidate : undefined;

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "60px 24px" }}>
      <div className="blueprint" style={{ padding: "32px 28px" }}>
        <h1 style={{ font: "600 26px/1.2 var(--font-heading)", marginBottom: 10 }}>{t.requestSent}</h1>
        {no && (
          <p style={{ fontSize: 15, marginBottom: 10 }}>
            {t.requestNumberLabel}:{" "}
            <strong style={{ fontFamily: "var(--font-mono, monospace)" }}>{no}</strong>
          </p>
        )}
        <p style={{ fontSize: 14, marginBottom: 8 }}>{t.requestSentBody}</p>
        <p
          style={{
            fontSize: 13,
            color: "color-mix(in srgb, var(--color-text) 65%, transparent)",
            marginBottom: 20,
          }}
        >
          {t.requestNotAnOrder}
        </p>
        <Link href={localePath(l, "catalog")} className="btn" style={{ padding: "9px 18px" }}>
          {t.continueShopping}
        </Link>
      </div>
    </main>
  );
}
