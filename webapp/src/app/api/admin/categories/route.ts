import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toCategoryDTO } from "@/lib/serialize";
import { parseCategoryInput, ValidationError } from "@/lib/admin-content";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await prisma.category.findMany({
    orderBy: { order: "asc" },
    include: { _count: { select: { products: true } } },
  });
  return NextResponse.json({
    categories: rows.map((c) => ({ ...toCategoryDTO(c), productCount: c._count.products })),
  });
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
    input = parseCategoryInput(body);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  if (await prisma.category.findUnique({ where: { id: input.id } })) {
    return NextResponse.json({ error: `Category id "${input.id}" already exists` }, { status: 409 });
  }

  const created = await prisma.category.create({ data: input });
  return NextResponse.json({ category: { ...toCategoryDTO(created), productCount: 0 } });
}
