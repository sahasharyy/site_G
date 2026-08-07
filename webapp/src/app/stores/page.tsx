import type { Metadata } from "next";
import { getAllStores } from "@/lib/content";
import { StoresView } from "@/components/stores-view";

export const metadata: Metadata = {
  title: "Магазини",
  description: "Шоуруми Geberit та офіційні дилери в містах України.",
  alternates: { canonical: "/stores" },
};

export default async function StoresPage() {
  const stores = await getAllStores();
  return <StoresView stores={stores} />;
}
