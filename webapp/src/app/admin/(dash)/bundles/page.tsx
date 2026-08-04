import { getAllBundles } from "@/lib/content";
import { getAllProducts } from "@/lib/catalog";
import { BundlesManager } from "@/components/admin/bundles-manager";

export const dynamic = "force-dynamic";

export default async function AdminBundlesPage() {
  const [bundles, products] = await Promise.all([getAllBundles(), getAllProducts()]);
  return <BundlesManager initialBundles={bundles} products={products} />;
}
