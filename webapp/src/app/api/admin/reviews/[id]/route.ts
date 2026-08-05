import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const reviewId = Number(id);
  if (!Number.isInteger(reviewId)) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const existing = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await prisma.review.delete({ where: { id: reviewId } });
  return NextResponse.json({ ok: true });
}
