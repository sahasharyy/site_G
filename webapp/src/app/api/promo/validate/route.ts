import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export async function POST(request: Request) {
  let body: { code?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ valid: false }, { status: 400 });
  }
  const code = String(body.code ?? "").trim().toUpperCase();
  if (!code) return NextResponse.json({ valid: false });

  const promo = await prisma.promoCode.findUnique({ where: { code } });
  if (!promo || !promo.active) return NextResponse.json({ valid: false });

  return NextResponse.json({ valid: true, code: promo.code, rate: promo.rate });
}
