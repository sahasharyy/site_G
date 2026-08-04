export class ValidationError extends Error {}

function str(v: unknown, field: string, { required = true } = {}): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) throw new ValidationError(`Field "${field}" is required`);
  return s;
}

export interface BundleInput {
  id: string;
  nameUa: string;
  nameEn: string;
  descUa: string;
  descEn: string;
  price: number;
  itemIds: string[];
}

export function parseBundleInput(body: unknown, existingId?: string): BundleInput {
  if (typeof body !== "object" || body === null) throw new ValidationError("Invalid body");
  const b = body as Record<string, unknown>;

  const id = existingId ?? str(b.id, "id").toLowerCase().replace(/[^a-z0-9-]/g, "-");
  if (!id) throw new ValidationError("Bundle id is required");

  const price = Math.max(0, Math.round(Number(b.price)));
  if (!Number.isFinite(price) || price <= 0) throw new ValidationError("Price must be a positive number");

  const itemIds = Array.isArray(b.itemIds)
    ? b.itemIds.map((x) => String(x)).filter(Boolean)
    : [];
  if (itemIds.length < 2) throw new ValidationError("A bundle needs at least two products");

  return {
    id,
    nameUa: str(b.nameUa, "nameUa"),
    nameEn: str(b.nameEn, "nameEn"),
    descUa: str(b.descUa, "descUa", { required: false }),
    descEn: str(b.descEn, "descEn", { required: false }),
    price,
    itemIds,
  };
}

export interface StoreInput {
  cityUa: string;
  cityEn: string;
  name: string;
  addr: string;
  phone: string;
  hoursUa: string;
  hoursEn: string;
}

export function parseStoreInput(body: unknown): StoreInput {
  if (typeof body !== "object" || body === null) throw new ValidationError("Invalid body");
  const b = body as Record<string, unknown>;
  return {
    cityUa: str(b.cityUa, "cityUa"),
    cityEn: str(b.cityEn, "cityEn"),
    name: str(b.name, "name"),
    addr: str(b.addr, "addr"),
    phone: str(b.phone, "phone"),
    hoursUa: str(b.hoursUa, "hoursUa", { required: false }) || "Пн–Сб 10:00–20:00",
    hoursEn: str(b.hoursEn, "hoursEn", { required: false }) || "Mon–Sat 10:00–20:00",
  };
}
