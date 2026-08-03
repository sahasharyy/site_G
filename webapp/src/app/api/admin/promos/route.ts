import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toPromoDTO } from "@/lib/serialize";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await prisma.promoCode.findMany({ orderBy: { code: "asc" } });
  return NextResponse.json({ promos: rows.map(toPromoDTO) });
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  let body: { code?: unknown; rate?: unknown; active?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const code = String(body.code ?? "").trim().toUpperCase();
  if (!code) return NextResponse.json({ error: "Code is required" }, { status: 400 });
  const rate = Number(body.rate);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 1) {
    return NextResponse.json({ error: "Rate must be between 0 and 1 (e.g. 0.15)" }, { status: 400 });
  }

  const existing = await prisma.promoCode.findUnique({ where: { code } });
  if (existing) return NextResponse.json({ error: `Promo "${code}" already exists` }, { status: 409 });

  const created = await prisma.promoCode.create({
    data: { code, rate, active: body.active == null ? true : Boolean(body.active) },
  });
  return NextResponse.json({ promo: toPromoDTO(created) });
}
