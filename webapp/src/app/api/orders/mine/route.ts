import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { toOrderDTO } from "@/lib/serialize";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const nos = (url.searchParams.get("nos") ?? "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  if (nos.length === 0) return NextResponse.json({ orders: [] });

  const orders = await prisma.order.findMany({
    where: { no: { in: nos } },
    include: { items: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ orders: orders.map(toOrderDTO) });
}
