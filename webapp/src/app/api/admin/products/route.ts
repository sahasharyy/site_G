import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isAdmin } from "@/lib/admin-guard";
import { toProductDTO } from "@/lib/serialize";
import { parseProductInput, assertRelatedIdsExist, ValidationError } from "@/lib/admin-products";
import { productInclude } from "@/lib/queries";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await prisma.product.findMany({
    include: productInclude,
    orderBy: [{ categoryId: "asc" }, { nameUa: "asc" }],
  });
  return NextResponse.json({ products: rows.map(toProductDTO) });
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
    input = parseProductInput(body);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  const existing = await prisma.product.findUnique({ where: { id: input.id } });
  if (existing) return NextResponse.json({ error: `Product id "${input.id}" already exists` }, { status: 409 });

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

  const created = await prisma.product.create({
    data: {
      id: input.id,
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

  return NextResponse.json({ product: toProductDTO(created) });
}
