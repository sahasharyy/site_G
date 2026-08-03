import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toPromoDTO } from "@/lib/serialize";

export async function PATCH(request: Request, ctx: { params: Promise<{ code: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { code } = await ctx.params;
  const key = decodeURIComponent(code).toUpperCase();

  let body: { rate?: unknown; active?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const existing = await prisma.promoCode.findUnique({ where: { code: key } });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const data: { rate?: number; active?: boolean } = {};
  if (body.rate != null) {
    const rate = Number(body.rate);
    if (!Number.isFinite(rate) || rate <= 0 || rate >= 1) {
      return NextResponse.json({ error: "Rate must be between 0 and 1" }, { status: 400 });
    }
    data.rate = rate;
  }
  if (body.active != null) data.active = Boolean(body.active);

  const updated = await prisma.promoCode.update({ where: { code: key }, data });
  return NextResponse.json({ promo: toPromoDTO(updated) });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ code: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { code } = await ctx.params;
  const key = decodeURIComponent(code).toUpperCase();

  const usedBy = await prisma.order.count({ where: { promoCode: key } });
  if (usedBy > 0) {
    return NextResponse.json({ error: "Promo is used by existing orders; deactivate it instead of deleting." }, { status: 409 });
  }

  const existing = await prisma.promoCode.findUnique({ where: { code: key } });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  await prisma.promoCode.delete({ where: { code: key } });
  return NextResponse.json({ ok: true });
}
