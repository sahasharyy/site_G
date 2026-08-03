import type { StockStatus } from "./types";

export interface ProductInputSpec {
  key: string;
  valueUa: string;
  valueEn: string;
}
export interface ProductInputFinish {
  labelUa: string;
  labelEn: string;
  swatch: string;
}

export interface ProductInput {
  id: string;
  categoryId: string;
  sku: string;
  nameUa: string;
  nameEn: string;
  lineUa: string;
  lineEn: string;
  descUa: string;
  descEn: string;
  price: number;
  saleRate: number | null;
  popularity: number;
  badge: string | null;
  unit: string | null;
  stockStatus: StockStatus;
  lowQty: number | null;
  warrantyEligible: boolean;
  specs: ProductInputSpec[];
  finishes: ProductInputFinish[];
}

const STOCK_STATUSES: StockStatus[] = ["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK", "PREORDER"];

export class ValidationError extends Error {}

function str(v: unknown, field: string, { required = true } = {}): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw new ValidationError(`Field "${field}" is required`);
  return s;
}

function num(v: unknown, field: string): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) throw new ValidationError(`Field "${field}" must be a number`);
  return n;
}

/**
 * Validate and normalize an incoming product payload.
 * When `existingId` is provided (update), the id is taken from the route, not the body.
 */
export function parseProductInput(body: unknown, existingId?: string): ProductInput {
  if (typeof body !== "object" || body === null) throw new ValidationError("Invalid body");
  const b = body as Record<string, unknown>;

  const id = existingId ?? str(b.id, "id").toLowerCase().replace(/[^a-z0-9-]/g, "-");
  if (!id) throw new ValidationError("Product id is required");

  const price = Math.max(0, Math.round(num(b.price, "price")));
  const popularity = Math.max(0, Math.min(100, Math.round(b.popularity == null ? 50 : num(b.popularity, "popularity"))));

  let saleRate: number | null = null;
  if (b.saleRate != null && b.saleRate !== "") {
    const r = num(b.saleRate, "saleRate");
    if (r < 0 || r >= 1) throw new ValidationError("saleRate must be between 0 and 1 (e.g. 0.15)");
    saleRate = r;
  }

  const stockStatus = STOCK_STATUSES.includes(b.stockStatus as StockStatus)
    ? (b.stockStatus as StockStatus)
    : "IN_STOCK";

  let lowQty: number | null = null;
  if (stockStatus === "LOW_STOCK") {
    lowQty = Math.max(1, Math.round(b.lowQty == null ? 1 : num(b.lowQty, "lowQty")));
  } else if (b.lowQty != null && b.lowQty !== "") {
    lowQty = Math.max(0, Math.round(num(b.lowQty, "lowQty")));
  }

  const badgeRaw = typeof b.badge === "string" ? b.badge.trim() : "";
  const badge = badgeRaw === "new" || badgeRaw === "sale" ? badgeRaw : null;

  const unitRaw = typeof b.unit === "string" ? b.unit.trim() : "";
  const unit = unitRaw === "perM" ? "perM" : null;

  const specsRaw = Array.isArray(b.specs) ? b.specs : [];
  const specs: ProductInputSpec[] = specsRaw
    .map((s) => {
      const so = (s ?? {}) as Record<string, unknown>;
      return {
        key: str(so.key, "spec.key", { required: false }),
        valueUa: str(so.valueUa, "spec.valueUa", { required: false }),
        valueEn: str(so.valueEn, "spec.valueEn", { required: false }),
      };
    })
    .filter((s) => s.key && (s.valueUa || s.valueEn));

  const finishesRaw = Array.isArray(b.finishes) ? b.finishes : [];
  const finishes: ProductInputFinish[] = finishesRaw
    .map((f) => {
      const fo = (f ?? {}) as Record<string, unknown>;
      return {
        labelUa: str(fo.labelUa, "finish.labelUa", { required: false }),
        labelEn: str(fo.labelEn, "finish.labelEn", { required: false }),
        swatch: str(fo.swatch, "finish.swatch", { required: false }) || "#cccccc",
      };
    })
    .filter((f) => f.labelUa || f.labelEn);

  return {
    id,
    categoryId: str(b.categoryId, "categoryId"),
    sku: str(b.sku, "sku"),
    nameUa: str(b.nameUa, "nameUa"),
    nameEn: str(b.nameEn, "nameEn"),
    lineUa: str(b.lineUa, "lineUa", { required: false }),
    lineEn: str(b.lineEn, "lineEn", { required: false }),
    descUa: str(b.descUa, "descUa", { required: false }),
    descEn: str(b.descEn, "descEn", { required: false }),
    price,
    saleRate,
    popularity,
    badge,
    unit,
    stockStatus,
    lowQty,
    warrantyEligible: Boolean(b.warrantyEligible),
    specs,
    finishes,
  };
}
