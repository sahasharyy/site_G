import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { toOrderDTO } from "@/lib/serialize";

export async function GET(_request: Request, ctx: { params: Promise<{ no: string }> }) {
  const { no } = await ctx.params;
  const order = await prisma.order.findUnique({
    where: { no: no.toUpperCase() },
    include: { items: true },
  });
  if (!order) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ order: toOrderDTO(order) });
}
