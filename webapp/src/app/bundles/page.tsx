import { getAllBundles } from "@/lib/content";
import { BundlesView } from "@/components/bundles-view";

export default async function BundlesPage() {
  const bundles = await getAllBundles();
  return <BundlesView bundles={bundles} />;
}
