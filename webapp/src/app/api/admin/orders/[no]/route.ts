import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toOrderDTO } from "@/lib/serialize";

export async function PATCH(request: Request, ctx: { params: Promise<{ no: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { no } = await ctx.params;

  let body: { status?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  const status = Number(body.status);
  if (!Number.isInteger(status) || status < 0 || status > 3) {
    return NextResponse.json({ error: "status must be 0–3" }, { status: 400 });
  }

  const existing = await prisma.order.findUnique({ where: { no: no.toUpperCase() } });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const updated = await prisma.order.update({
    where: { no: no.toUpperCase() },
    data: { status },
    include: { items: true },
  });

  return NextResponse.json({ order: toOrderDTO(updated) });
}
