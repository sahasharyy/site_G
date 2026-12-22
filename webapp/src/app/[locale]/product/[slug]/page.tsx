import type { Metadata } from "next";
import { jsonLdScript } from "@/lib/seo/json-ld";
import Link from "next/link";
import { notFound } from "next/navigation";
import { productBySlug, type ProductPageData } from "@/lib/product-page";
import { ProductView } from "@/components/product-view";
import { Breadcrumb } from "@/components/catalog-view";
import { siteUrl, SITE_NAME } from "@/lib/site";
import { fillTemplate, dictionary, isLocale, localeAlternates, localePath, type Locale } from "@/lib/locale";
import { MarketingEvent } from "@/components/marketing";
import { uah } from "@/lib/marketing/events";

export const dynamic = "force-dynamic";

/**
 * A product page. Server-rendered, complete on arrival.
 *
 * A discontinued or replaced position answers **200**, not 404: someone
 * following an old quote or an old link is exactly the person who needs to be
 * told what replaced it, and the accumulated link is worth keeping.
 */

/** schema.org availability for the three states the contract distinguishes. */
function availabilityUrl(p: ProductPageData): string {
  if (p.lifecycle !== "ACTIVE") return "https://schema.org/Discontinued";
  switch (p.availability.kind) {
    case "in_stock":
      return "https://schema.org/InStock";
    case "in_transit":
      return "https://schema.org/BackOrder";
    default:
      return "https://schema.org/BackOrder";
  }
}

export async function generateMetadata(props: {
  params: Promise<{ locale: string; slug: string }>;
}): Promise<Metadata> {
  const { locale, slug } = await props.params;
  if (!isLocale(locale)) return {};
  const p = await productBySlug(slug, locale);
  if (!p) return { title: "404" };

  const url = `${siteUrl()}${localePath(locale, `product/${p.slug}`)}`;
  const description =
    // The fallback is in the page's language; it used to say «артикул» on English pages.
    p.description ?? fillTemplate(dictionary(locale).metaProduct, { name: p.nameUk, article: p.article });

  return {
    title: `${p.nameUk} — ${p.article}`,
    description,
    alternates: { canonical: url, languages: localeAlternates(`product/${p.slug}`, siteUrl()) },
    openGraph: {
      type: "website",
      url,
      siteName: SITE_NAME,
      title: `${p.nameUk} — ${p.article}`,
      description,
      images: p.photos[0] ? [p.photos[0].src] : undefined,
    },
  };
}

export default async function ProductPage(props: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await props.params;
  if (!isLocale(locale)) notFound();
  const l = locale as Locale;
  const p = await productBySlug(slug, l);
  if (!p) notFound();

  const url = `${siteUrl()}${localePath(l, `product/${p.slug}`)}`;

  // `mpn` is the manufacturer's own number and the field that makes a Geberit
  // article machine-readable — the roadmap calls it obligatory, and it is the
  // whole point of keeping the article verbatim everywhere else.
  const productLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.nameUk,
    sku: p.article,
    mpn: p.article,
    brand: { "@type": "Brand", name: "Geberit" },
    ...(p.description ? { description: p.description } : {}),
    ...(p.photos.length > 0 ? { image: p.photos.map((m) => m.src) } : {}),
    ...(p.category ? { category: p.category.nameUk } : {}),
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "UAH",
      price: p.price.uah,
      availability: availabilityUrl(p),
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@type": "Organization", name: SITE_NAME },
    },
  };

  const crumbs = [
    { name: "Catalogue", item: `${siteUrl()}${localePath(l, "catalog")}` },
    ...(p.category?.trail ?? []).map((c) => ({
      name: c.nameUk,
      item: `${siteUrl()}${localePath(l, `category/${c.slug}`)}`,
    })),
    ...(p.category
      ? [{ name: p.category.nameUk, item: `${siteUrl()}${localePath(l, `category/${p.category.slug}`)}` }]
      : []),
    { name: p.nameUk, item: url },
  ];
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: c.item,
    })),
  };

  return (
    <main style={{ maxWidth: 1240, margin: "0 auto", padding: "40px 24px" }}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(productLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(breadcrumbLd) }} />
      <MarketingEvent
        event={{
          path: localePath(l, `product/${p.slug}`),
          name: "view_item",
          items: [{ id: p.article, name: p.nameUk, category: p.category?.nameUk, price: uah(p.price.uah), qty: 1 }],
          value: uah(p.price.uah),
        }}
      />

      {p.category ? (
        <Breadcrumb
          trail={[...p.category.trail, { slug: p.category.slug, nameUk: p.category.nameUk }]}
          current={p.nameUk}
          locale={l}
        />
      ) : (
        <nav style={{ fontSize: 12, marginBottom: 10 }}>
          <Link
            href={localePath(l, "catalog")}
            style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}
          >
            Catalogue
          </Link>
        </nav>
      )}

      <h1 style={{ font: "600 30px/1.15 var(--font-heading)", letterSpacing: ".02em", marginBottom: 22 }}>
        {p.nameUk}
      </h1>

      <ProductView product={p} locale={l} />
    </main>
  );
}
