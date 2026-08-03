import { Suspense } from "react";
import { OrdersManager } from "@/components/admin/orders-manager";

export const dynamic = "force-dynamic";

export default function AdminOrdersPage() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Orders</h1>
      <Suspense fallback={null}>
        <OrdersManager />
      </Suspense>
    </div>
  );
}
