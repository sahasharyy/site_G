import Link from "next/link";
import { getDashboardStats } from "@/lib/admin-stats";
import { money } from "@/lib/money";
import { StatTile } from "@/components/admin/stat-tile";
import { BlueprintCorners } from "@/components/blueprint-corners";

export const dynamic = "force-dynamic";

const STATUS_LABELS = ["Received", "Packing", "Shipped", "Delivered"];

export default async function AdminDashboardPage() {
  const stats = await getDashboardStats();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
      <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Dashboard</h1>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 16 }}>
        <StatTile label="Orders" value={stats.orderCount} sub={`${stats.openOrders} open`} />
        <StatTile label="Revenue" value={money(stats.revenue, "en")} sub="all orders" />
        <StatTile label="Products" value={stats.productCount} />
        <StatTile label="Low / out of stock" value={stats.lowStock.length} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24, alignItems: "start" }}>
        <section className="blueprint" style={{ background: "transparent", padding: 20 }}>
          <BlueprintCorners />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20, textTransform: "uppercase" }}>Recent orders</h2>
            <Link href="/admin/orders" style={{ fontSize: 13 }}>View all</Link>
          </div>
          {stats.recentOrders.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>No orders yet.</p>
          ) : (
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {stats.recentOrders.map((o) => (
                  <tr key={o.no}>
                    <td>
                      <Link href={`/admin/orders?focus=${o.no}`} style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>
                        {o.no}
                      </Link>
                    </td>
                    <td>{o.name}</td>
                    <td>{STATUS_LABELS[o.status] ?? o.status}</td>
                    <td style={{ textAlign: "right" }}>{money(o.total, "en")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="blueprint" style={{ background: "transparent", padding: 20 }}>
          <BlueprintCorners />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20, textTransform: "uppercase" }}>Stock alerts</h2>
            <Link href="/admin/products" style={{ fontSize: 13 }}>Manage</Link>
          </div>
          {stats.lowStock.length === 0 ? (
            <p style={{ margin: 0, fontSize: 14, color: "color-mix(in srgb,var(--color-text) 55%,transparent)" }}>Everything is in stock.</p>
          ) : (
            <table className="table" style={{ margin: 0 }}>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Status</th>
                  <th style={{ textAlign: "right" }}>Qty left</th>
                </tr>
              </thead>
              <tbody>
                {stats.lowStock.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link href={`/admin/products/${p.id}`} style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>
                        {p.name}
                      </Link>
                    </td>
                    <td style={{ color: p.status === "OUT_OF_STOCK" ? "#c0392b" : "#c07a2b" }}>
                      {p.status === "OUT_OF_STOCK" ? "Out of stock" : "Low stock"}
                    </td>
                    <td style={{ textAlign: "right" }}>{p.status === "OUT_OF_STOCK" ? "0" : p.qty ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}
