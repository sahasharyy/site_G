import { PromosManager } from "@/components/admin/promos-manager";

export const dynamic = "force-dynamic";

export default function AdminPromosPage() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Promo codes</h1>
      <PromosManager />
    </div>
  );
}
