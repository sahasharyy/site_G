import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toStoreDTO } from "@/lib/serialize";
import { parseStoreInput, ValidationError } from "@/lib/admin-content";

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) ? n : null;
}

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const storeId = parseId(id);
  if (storeId === null) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (!(await prisma.store.findUnique({ where: { id: storeId } }))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  let input;
  try {
    input = parseStoreInput(body);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const updated = await prisma.store.update({ where: { id: storeId }, data: input });
  return NextResponse.json({ store: toStoreDTO(updated) });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const storeId = parseId(id);
  if (storeId === null) return NextResponse.json({ error: "not_found" }, { status: 404 });
  if (!(await prisma.store.findUnique({ where: { id: storeId } }))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  await prisma.store.delete({ where: { id: storeId } });
  return NextResponse.json({ ok: true });
}
