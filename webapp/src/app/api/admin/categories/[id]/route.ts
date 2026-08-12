import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toCategoryDTO } from "@/lib/serialize";
import { parseCategoryInput, ValidationError } from "@/lib/admin-content";

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  if (!(await prisma.category.findUnique({ where: { id } }))) {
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
    input = parseCategoryInput(body, id);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const updated = await prisma.category.update({
    where: { id },
    data: { nameUa: input.nameUa, nameEn: input.nameEn, icon: input.icon, order: input.order },
    include: { _count: { select: { products: true } } },
  });
  return NextResponse.json({ category: { ...toCategoryDTO(updated), productCount: updated._count.products } });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  if (!(await prisma.category.findUnique({ where: { id } }))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  // Products carry a required category, so refuse rather than orphan them.
  const products = await prisma.product.count({ where: { categoryId: id } });
  if (products > 0) {
    return NextResponse.json(
      { error: `${products} product(s) still use this category — move them to another category first.` },
      { status: 409 }
    );
  }

  await prisma.category.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
