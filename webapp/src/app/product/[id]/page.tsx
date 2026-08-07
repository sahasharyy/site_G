import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getProduct } from "@/lib/catalog";
import { effPrice, ratingOf, ratingCountOf } from "@/lib/pricing";
import { siteUrl, SITE_NAME } from "@/lib/site";
import { ProductDetailView } from "@/components/product-detail-view";
import type { ProductDTO } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await getProduct(id);
  if (!p) return { title: "Product not found" };

  const title = `${p.nameUa} — ${p.lineUa}`;
  const description = p.descUa;
  const canonical = `/product/${p.id}`;
  const image = p.hasImage ? `/api/images/${p.id}?v=${p.imageVersion ?? ""}` : undefined;

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: {
      type: "website",
      title: `${p.nameUa} · ${SITE_NAME}`,
      description,
      url: canonical,
      images: image ? [{ url: image }] : undefined,
    },
    twitter: {
      card: image ? "summary_large_image" : "summary",
      title: `${p.nameUa} · ${SITE_NAME}`,
      description,
    },
  };
}

function ProductJsonLd({ p }: { p: ProductDTO }) {
  const base = siteUrl();
  const availability =
    p.stockStatus === "OUT_OF_STOCK"
      ? "https://schema.org/OutOfStock"
      : p.stockStatus === "PREORDER"
        ? "https://schema.org/PreOrder"
        : "https://schema.org/InStock";

  const json = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.nameEn,
    sku: p.sku,
    description: p.descEn,
    brand: { "@type": "Brand", name: "Geberit" },
    category: p.categoryId,
    ...(p.hasImage ? { image: `${base}/api/images/${p.id}?v=${p.imageVersion ?? ""}` } : {}),
    offers: {
      "@type": "Offer",
      price: effPrice(p),
      priceCurrency: "UAH",
      availability,
      url: `${base}/product/${p.id}`,
    },
    aggregateRating: {
      "@type": "AggregateRating",
      ratingValue: ratingOf(p),
      reviewCount: ratingCountOf(p),
      bestRating: 5,
      worstRating: 1,
    },
  };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(json) }} />;
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProduct(id);
  if (!p) notFound();

  return (
    <>
      <ProductJsonLd p={p} />
      <ProductDetailView id={id} />
    </>
  );
}
