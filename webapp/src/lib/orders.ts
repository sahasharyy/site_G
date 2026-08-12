import { prisma } from "./db";
import { effPrice } from "./pricing";
import { deliveryCost as computeDeliveryCost } from "./pricing";
import type { ShipMethod, PayMethod } from "./types";

export interface PlaceOrderItemInput {
  id: string;
  finish: number | null;
  qty: number;
}

export interface PlaceOrderInput {
  items: PlaceOrderItemInput[];
  name: string;
  phone: string;
  email?: string | null;
  city?: string | null;
  branch?: string | null;
  ship: ShipMethod;
  pay: PayMethod;
  promoCode?: string | null;
}

export class OrderError extends Error {
  code: string;
  details?: unknown;
  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

function genOrderNo(): string {
  return "GB-" + String(Math.floor(100000 + Math.random() * 899999));
}

export async function placeOrder(input: PlaceOrderInput) {
  if (!input.items?.length) throw new OrderError("empty_cart", "Cart is empty");
  if (!input.name?.trim() || !input.phone?.trim()) {
    throw new OrderError("missing_contact", "Name and phone are required");
  }

  const ids = Array.from(new Set(input.items.map((l) => l.id)));
  const products = await prisma.product.findMany({
    where: { id: { in: ids } },
    include: { finishes: true },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const unavailable: string[] = [];
  const lines = input.items.map((line) => {
    const p = byId.get(line.id);
    if (!p) {
      unavailable.push(line.id);
      return null;
    }
    const finish = line.finish != null ? p.finishes.find((f) => f.order === line.finish) : null;
    const unitPrice = effPrice({ price: p.price, saleRate: p.saleRate, id: p.id });
    return {
      product: p,
      qty: Math.max(1, Math.floor(line.qty)),
      unitPrice,
      finishSnap: finish ? JSON.stringify({ ua: finish.labelUa, en: finish.labelEn }) : null,
    };
  });

  if (unavailable.length > 0) {
    throw new OrderError("unavailable_items", "Some items are no longer available", { ids: unavailable });
  }

  const validLines = lines.filter((l): l is NonNullable<typeof l> => l !== null);

  // Inventory check: pre-order items aren't gated; everything else needs enough
  // on-hand stock across all of its cart lines (finish variants share one count).
  const requestedByProduct = new Map<string, number>();
  for (const l of validLines) {
    requestedByProduct.set(l.product.id, (requestedByProduct.get(l.product.id) ?? 0) + l.qty);
  }
  const insufficient: string[] = [];
  for (const [pid, qty] of requestedByProduct) {
    const p = byId.get(pid)!;
    if (!p.preorder && p.stockQty < qty) insufficient.push(pid);
  }
  if (insufficient.length > 0) {
    throw new OrderError("unavailable_items", "Not enough stock for some items", { ids: insufficient });
  }
  const subtotal = validLines.reduce((a, l) => a + l.unitPrice * l.qty, 0);

  let promoCode: string | null = null;
  let discount = 0;
  if (input.promoCode) {
    const promo = await prisma.promoCode.findUnique({ where: { code: input.promoCode.trim().toUpperCase() } });
    if (promo && promo.active) {
      promoCode = promo.code;
      discount = Math.round(subtotal * promo.rate);
    }
  }

  const delivery = computeDeliveryCost(subtotal - discount, subtotal);
  const total = subtotal - discount + delivery;

  let no = genOrderNo();
  for (let i = 0; i < 6; i++) {
    const existing = await prisma.order.findUnique({ where: { no } });
    if (!existing) break;
    no = genOrderNo();
  }

  const order = await prisma.order.create({
    data: {
      no,
      name: input.name.trim(),
      phone: input.phone.trim(),
      email: input.email?.trim() || null,
      city: input.city?.trim() || null,
      branch: input.branch?.trim() || null,
      ship: input.ship,
      pay: input.pay,
      subtotal,
      discount,
      deliveryCost: delivery,
      total,
      promoCode,
      items: {
        create: validLines.map((l) => ({
          productId: l.product.id,
          nameSnap: l.product.nameUa,
          catSnap: l.product.categoryId,
          finishSnap: l.finishSnap,
          unitPrice: l.unitPrice,
          qty: l.qty,
        })),
      },
    },
    include: { items: true },
  });

  // Decrement on-hand stock for every non-pre-order product (clamped at zero).
  for (const [pid, qty] of requestedByProduct) {
    const p = byId.get(pid)!;
    if (p.preorder) continue;
    await prisma.product.update({
      where: { id: pid },
      data: { stockQty: Math.max(0, p.stockQty - qty) },
    });
  }

  return order;
}
