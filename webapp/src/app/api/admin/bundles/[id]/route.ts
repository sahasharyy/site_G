import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toBundleDTO } from "@/lib/serialize";
import { parseBundleInput, ValidationError } from "@/lib/admin-content";
import { productInclude } from "@/lib/queries";

const bundleInclude = {
  items: {
    orderBy: { order: "asc" as const },
    include: { product: { include: productInclude } },
  },
};

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  if (!(await prisma.bundle.findUnique({ where: { id } }))) {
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
    input = parseBundleInput(body, id);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const products = await prisma.product.findMany({ where: { id: { in: input.itemIds } }, select: { id: true } });
  const known = new Set(products.map((p) => p.id));
  const missing = input.itemIds.filter((pid) => !known.has(pid));
  if (missing.length) return NextResponse.json({ error: `Unknown products: ${missing.join(", ")}` }, { status: 400 });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.bundleItem.deleteMany({ where: { bundleId: id } });
    return tx.bundle.update({
      where: { id },
      data: {
        nameUa: input.nameUa,
        nameEn: input.nameEn,
        descUa: input.descUa,
        descEn: input.descEn,
        price: input.price,
        items: { create: input.itemIds.map((productId, i) => ({ productId, order: i })) },
      },
      include: bundleInclude,
    });
  });
  return NextResponse.json({ bundle: toBundleDTO(updated) });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  if (!(await prisma.bundle.findUnique({ where: { id } }))) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  await prisma.bundle.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
