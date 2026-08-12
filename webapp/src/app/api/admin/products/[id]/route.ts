import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toProductDTO } from "@/lib/serialize";
import { parseProductInput, assertRelatedIdsExist, ValidationError } from "@/lib/admin-products";
import { productInclude } from "@/lib/queries";

export async function GET(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;
  const row = await prisma.product.findUnique({
    where: { id },
    include: productInclude,
  });
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ product: toProductDTO(row) });
}

export async function PUT(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) return NextResponse.json({ error: "not_found" }, { status: 404 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  }

  let input;
  try {
    input = parseProductInput(body, id);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const cat = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!cat) return NextResponse.json({ error: `Unknown category "${input.categoryId}"` }, { status: 400 });

  try {
    await assertRelatedIdsExist(input.relatedIds, (ids) =>
      prisma.product.findMany({ where: { id: { in: ids } }, select: { id: true } })
    );
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.spec.deleteMany({ where: { productId: id } });
    await tx.finish.deleteMany({ where: { productId: id } });
    await tx.productLink.deleteMany({ where: { productId: id } });
    return tx.product.update({
      where: { id },
      data: {
        categoryId: input.categoryId,
        sku: input.sku,
        nameUa: input.nameUa,
        nameEn: input.nameEn,
        lineUa: input.lineUa,
        lineEn: input.lineEn,
        descUa: input.descUa,
        descEn: input.descEn,
        price: input.price,
        saleRate: input.saleRate,
        popularity: input.popularity,
        badge: input.badge,
        unit: input.unit,
        stockQty: input.stockQty,
        preorder: input.preorder,
        warrantyEligible: input.warrantyEligible,
        specs: { create: input.specs.map((s, i) => ({ key: s.key, valueUa: s.valueUa, valueEn: s.valueEn, order: i })) },
        finishes: { create: input.finishes.map((f, i) => ({ labelUa: f.labelUa, labelEn: f.labelEn, swatch: f.swatch, order: i })) },
        links: { create: input.relatedIds.map((relatedId, i) => ({ relatedId, order: i })) },
      },
      include: productInclude,
    });
  });

  return NextResponse.json({ product: toProductDTO(updated) });
}

export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await ctx.params;

  const orderItems = await prisma.orderItem.count({ where: { productId: id } });
  if (orderItems > 0) {
    // Preserve order history — detach instead of hard-deleting.
    return NextResponse.json(
      { error: "Product appears in existing orders; set it to Out of stock instead of deleting." },
      { status: 409 }
    );
  }

  const bundleItems = await prisma.bundleItem.count({ where: { productId: id } });
  if (bundleItems > 0) {
    return NextResponse.json({ error: "Product is part of a bundle; remove it from the bundle first." }, { status: 409 });
  }

  await prisma.product.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
