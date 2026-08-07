import type { Metadata } from "next";
import { getAllBundles } from "@/lib/content";
import { BundlesView } from "@/components/bundles-view";

export const metadata: Metadata = {
  title: "Акційні комплекти",
  description: "Готові комплекти Geberit — інсталяція, клавіша та кераміка за вигідною ціною.",
  alternates: { canonical: "/bundles" },
};

export default async function BundlesPage() {
  const bundles = await getAllBundles();
  return <BundlesView bundles={bundles} />;
}
