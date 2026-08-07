import type { Metadata } from "next";
import { Suspense } from "react";
import { getAllCategories } from "@/lib/catalog";
import { ListingView } from "@/components/listing-view";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  if (id === "all") {
    return { title: "Усі вироби", description: "Каталог сантехніки Geberit — усі вироби.", alternates: { canonical: "/category/all" } };
  }
  const categories = await getAllCategories();
  const cat = categories.find((c) => c.id === id);
  if (!cat) return { title: "Категорія" };
  return {
    title: cat.nameUa,
    description: `${cat.nameUa} Geberit — оригінальна продукція з доставкою по Україні.`,
    alternates: { canonical: `/category/${cat.id}` },
    openGraph: { title: `${cat.nameUa} · Geberit`, url: `/category/${cat.id}` },
  };
}

export default async function CategoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <ListingView mode="category" catId={id} />
    </Suspense>
  );
}
