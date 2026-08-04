import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toStoreDTO } from "@/lib/serialize";
import { parseStoreInput, ValidationError } from "@/lib/admin-content";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await prisma.store.findMany({ orderBy: { id: "asc" } });
  return NextResponse.json({ stores: rows.map(toStoreDTO) });
}

export async function POST(request: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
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

  const created = await prisma.store.create({ data: input });
  return NextResponse.json({ store: toStoreDTO(created) });
}
