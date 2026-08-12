import { prisma } from "./db";
import { LOW_STOCK_THRESHOLD } from "./pricing";

export interface DashboardStats {
  orderCount: number;
  revenue: number;
  openOrders: number;
  productCount: number;
  lowStock: { id: string; name: string; qty: number; status: "LOW_STOCK" | "OUT_OF_STOCK" }[];
  recentOrders: { no: string; createdAt: string; total: number; status: number; name: string }[];
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const [orderCount, revenueAgg, openOrders, productCount, lowStockRows, recentRows] = await Promise.all([
    prisma.order.count(),
    prisma.order.aggregate({ _sum: { total: true } }),
    prisma.order.count({ where: { status: { lt: 3 } } }),
    prisma.product.count(),
    prisma.product.findMany({
      // In-stock alerts exclude pre-order items (they're intentionally at 0).
      where: { preorder: false, stockQty: { lte: LOW_STOCK_THRESHOLD } },
      orderBy: { stockQty: "asc" },
      select: { id: true, nameUa: true, stockQty: true },
    }),
    prisma.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { no: true, createdAt: true, total: true, status: true, name: true },
    }),
  ]);

  return {
    orderCount,
    revenue: revenueAgg._sum.total ?? 0,
    openOrders,
    productCount,
    lowStock: lowStockRows.map((p) => ({
      id: p.id,
      name: p.nameUa,
      qty: p.stockQty,
      status: p.stockQty <= 0 ? "OUT_OF_STOCK" : "LOW_STOCK",
    })),
    recentOrders: recentRows.map((o) => ({
      no: o.no,
      createdAt: o.createdAt.toISOString(),
      total: o.total,
      status: o.status,
      name: o.name,
    })),
  };
}
