import Link from "next/link";
import { getAllProducts, getAllCategories } from "@/lib/catalog";
import { money } from "@/lib/money";
import { effPrice } from "@/lib/pricing";
import { BlueprintCorners } from "@/components/blueprint-corners";

export const dynamic = "force-dynamic";

const STOCK_LABELS: Record<string, { label: string; color: string }> = {
  IN_STOCK: { label: "In stock", color: "var(--color-accent)" },
  LOW_STOCK: { label: "Low stock", color: "#c07a2b" },
  OUT_OF_STOCK: { label: "Out of stock", color: "#c0392b" },
  PREORDER: { label: "Pre-order", color: "#c07a2b" },
};

export default async function AdminProductsPage() {
  const [products, categories] = await Promise.all([getAllProducts(), getAllCategories()]);
  const catName = new Map(categories.map((c) => [c.id, c.nameEn]));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h1 style={{ margin: 0, fontSize: 30, textTransform: "uppercase" }}>Products</h1>
        <Link href="/admin/products/new" className="btn btn-primary" style={{ height: 40 }}>
          + New product
        </Link>
      </div>

      <div className="blueprint" style={{ background: "transparent", overflowX: "auto" }}>
        <BlueprintCorners />
        <table className="table" style={{ margin: 0, minWidth: 720 }}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Category</th>
              <th>SKU</th>
              <th style={{ textAlign: "right" }}>Price</th>
              <th>Stock</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => {
              const stock = STOCK_LABELS[p.stockStatus] ?? STOCK_LABELS.IN_STOCK;
              return (
                <tr key={p.id}>
                  <td>
                    <Link href={`/admin/products/${p.id}`} style={{ fontFamily: "var(--font-heading)", fontWeight: 600 }}>
                      {p.nameEn}
                    </Link>
                  </td>
                  <td style={{ color: "color-mix(in srgb,var(--color-text) 65%,transparent)" }}>{catName.get(p.categoryId) ?? p.categoryId}</td>
                  <td style={{ fontSize: 12, color: "color-mix(in srgb,var(--color-text) 60%,transparent)" }}>{p.sku}</td>
                  <td style={{ textAlign: "right" }}>
                    {p.saleRate ? (
                      <span>
                        <span style={{ color: "var(--color-accent)" }}>{money(effPrice(p), "en")}</span>{" "}
                        <span style={{ textDecoration: "line-through", opacity: 0.5, fontSize: 12 }}>{money(p.price, "en")}</span>
                      </span>
                    ) : (
                      money(p.price, "en")
                    )}
                    {p.unit === "perM" ? " /m" : ""}
                  </td>
                  <td style={{ color: stock.color }}>
                    {stock.label}
                    {p.stockStatus === "LOW_STOCK" && p.lowQty != null ? ` (${p.lowQty})` : ""}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <Link href={`/admin/products/${p.id}`} style={{ fontSize: 13 }}>Edit</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
