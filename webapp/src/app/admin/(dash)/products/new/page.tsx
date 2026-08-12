import { getAllCategories, getAllProducts } from "@/lib/catalog";
import { ProductForm } from "@/components/admin/product-form";

export const dynamic = "force-dynamic";

export default async function NewProductPage() {
  const [categories, allProducts] = await Promise.all([getAllCategories(), getAllProducts()]);
  return <ProductForm categories={categories} allProducts={allProducts} />;
}
