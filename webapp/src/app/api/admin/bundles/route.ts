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

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const rows = await prisma.bundle.findMany({ orderBy: { order: "asc" }, include: bundleInclude });
  return NextResponse.json({ bundles: rows.map(toBundleDTO) });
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
    input = parseBundleInput(body);
  } catch (err) {
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }

  if (await prisma.bundle.findUnique({ where: { id: input.id } })) {
    return NextResponse.json({ error: `Bundle id "${input.id}" already exists` }, { status: 409 });
  }

  const products = await prisma.product.findMany({ where: { id: { in: input.itemIds } }, select: { id: true } });
  const known = new Set(products.map((p) => p.id));
  const missing = input.itemIds.filter((id) => !known.has(id));
  if (missing.length) return NextResponse.json({ error: `Unknown products: ${missing.join(", ")}` }, { status: 400 });

  const maxOrder = await prisma.bundle.aggregate({ _max: { order: true } });
  const created = await prisma.bundle.create({
    data: {
      id: input.id,
      nameUa: input.nameUa,
      nameEn: input.nameEn,
      descUa: input.descUa,
      descEn: input.descEn,
      price: input.price,
      order: (maxOrder._max.order ?? 0) + 1,
      items: { create: input.itemIds.map((productId, i) => ({ productId, order: i })) },
    },
    include: bundleInclude,
  });
  return NextResponse.json({ bundle: toBundleDTO(created) });
}
