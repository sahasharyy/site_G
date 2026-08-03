import { getAllStores } from "@/lib/content";
import { StoresView } from "@/components/stores-view";

export default async function StoresPage() {
  const stores = await getAllStores();
  return <StoresView stores={stores} />;
}
