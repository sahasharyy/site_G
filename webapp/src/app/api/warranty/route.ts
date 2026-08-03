import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

function genNo(): string {
  return "GW-" + String(Math.floor(100000 + Math.random() * 899999));
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const productLabel = String(body.productLabel ?? "").trim();
  const serial = String(body.serial ?? "").trim();
  const name = String(body.name ?? "").trim();
  const email = String(body.email ?? "").trim();
  const dealer = body.dealer ? String(body.dealer).trim() : null;
  const purchaseDate = body.purchaseDate ? String(body.purchaseDate).trim() : null;

  if (!productLabel || !serial || !name || !email) {
    return NextResponse.json({ error: "missing_fields" }, { status: 400 });
  }

  let no = genNo();
  for (let i = 0; i < 5; i++) {
    const existing = await prisma.warrantyRegistration.findUnique({ where: { no } });
    if (!existing) break;
    no = genNo();
  }

  const reg = await prisma.warrantyRegistration.create({
    data: { no, productLabel, serial, purchaseDate, name, email, dealer },
  });

  return NextResponse.json({ no: reg.no });
}
