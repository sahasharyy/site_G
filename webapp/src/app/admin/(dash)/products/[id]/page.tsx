import { notFound } from "next/navigation";
import { getProduct, getAllCategories } from "@/lib/catalog";
import { ProductForm } from "@/components/admin/product-form";

export const dynamic = "force-dynamic";

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [product, categories] = await Promise.all([getProduct(id), getAllCategories()]);
  if (!product) notFound();
  return <ProductForm categories={categories} product={product} />;
}
