import type {
  ProductModel as PrismaProduct,
  SpecModel as PrismaSpec,
  FinishModel as PrismaFinish,
  ReviewModel as PrismaReview,
  CategoryModel as PrismaCategory,
  BundleModel as PrismaBundle,
  BundleItemModel as PrismaBundleItem,
  StoreModel as PrismaStore,
  PromoCodeModel as PrismaPromoCode,
  OrderModel as PrismaOrder,
  OrderItemModel as PrismaOrderItem,
} from "@/generated/prisma/models";
import type {
  ProductDTO,
  CategoryDTO,
  BundleDTO,
  StoreDTO,
  PromoCodeDTO,
  OrderDTO,
} from "./types";

type ProductWithRelations = PrismaProduct & {
  specs: PrismaSpec[];
  finishes: PrismaFinish[];
  reviews: PrismaReview[];
  image?: { updatedAt: Date } | null;
  links?: { relatedId: string; order: number }[];
};

export function toProductDTO(p: ProductWithRelations): ProductDTO {
  return {
    id: p.id,
    categoryId: p.categoryId,
    sku: p.sku,
    nameUa: p.nameUa,
    nameEn: p.nameEn,
    lineUa: p.lineUa,
    lineEn: p.lineEn,
    descUa: p.descUa,
    descEn: p.descEn,
    price: p.price,
    saleRate: p.saleRate ?? null,
    popularity: p.popularity,
    badge: p.badge ?? null,
    unit: p.unit ?? null,
    stockQty: p.stockQty,
    preorder: p.preorder,
    warrantyEligible: p.warrantyEligible,
    hasImage: !!p.image,
    imageVersion: p.image ? p.image.updatedAt.getTime() : null,
    relatedIds: (p.links ?? []).slice().sort((a, b) => a.order - b.order).map((l) => l.relatedId),
    specs: p.specs
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((s) => ({ key: s.key, valueUa: s.valueUa, valueEn: s.valueEn })),
    finishes: p.finishes
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((f) => ({ id: f.id, labelUa: f.labelUa, labelEn: f.labelEn, swatch: f.swatch })),
    reviews: p.reviews.map((r) => ({ id: r.id, author: r.author, rating: r.rating, textUa: r.textUa, textEn: r.textEn })),
  };
}

export function toCategoryDTO(c: PrismaCategory): CategoryDTO {
  return { id: c.id, nameUa: c.nameUa, nameEn: c.nameEn, icon: c.icon, order: c.order };
}

export function toBundleDTO(
  b: PrismaBundle & { items: (PrismaBundleItem & { product: ProductWithRelations })[] }
): BundleDTO {
  return {
    id: b.id,
    nameUa: b.nameUa,
    nameEn: b.nameEn,
    descUa: b.descUa,
    descEn: b.descEn,
    price: b.price,
    items: b.items
      .slice()
      .sort((a, c) => a.order - c.order)
      .map((it) => ({ product: toProductDTO(it.product) })),
  };
}

export function toStoreDTO(s: PrismaStore): StoreDTO {
  return {
    id: s.id,
    cityUa: s.cityUa,
    cityEn: s.cityEn,
    name: s.name,
    addr: s.addr,
    phone: s.phone,
    hoursUa: s.hoursUa,
    hoursEn: s.hoursEn,
  };
}

export function toPromoDTO(p: PrismaPromoCode): PromoCodeDTO {
  return { code: p.code, rate: p.rate, active: p.active };
}

export function toOrderDTO(o: PrismaOrder & { items: PrismaOrderItem[] }): OrderDTO {
  return {
    no: o.no,
    createdAt: o.createdAt.toISOString(),
    status: o.status,
    name: o.name,
    phone: o.phone,
    email: o.email ?? null,
    city: o.city ?? null,
    ship: o.ship,
    subtotal: o.subtotal,
    discount: o.discount,
    deliveryCost: o.deliveryCost,
    total: o.total,
    promoCode: o.promoCode ?? null,
    items: o.items.map((it) => ({
      productId: it.productId ?? null,
      nameSnap: it.nameSnap,
      catSnap: it.catSnap,
      finishSnap: it.finishSnap ?? null,
      unitPrice: it.unitPrice,
      qty: it.qty,
    })),
  };
}
