import { getAllStores } from "@/lib/content";
import { StoresManager } from "@/components/admin/stores-manager";

export const dynamic = "force-dynamic";

export default async function AdminStoresPage() {
  const stores = await getAllStores();
  return <StoresManager initialStores={stores} />;
}
