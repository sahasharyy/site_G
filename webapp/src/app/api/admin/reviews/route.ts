import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await prisma.review.findMany({
    orderBy: { createdAt: "desc" },
    include: { product: { select: { nameEn: true } } },
  });
  return NextResponse.json({
    reviews: rows.map((r) => ({
      id: r.id,
      productId: r.productId,
      productName: r.product.nameEn,
      author: r.author,
      rating: r.rating,
      text: r.textEn,
      createdAt: r.createdAt.toISOString(),
    })),
  });
}
