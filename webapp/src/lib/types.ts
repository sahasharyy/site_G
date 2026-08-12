/** Derived, for badge display only — the source of truth is stockQty + preorder. */
export type StockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" | "PREORDER";
export type ShipMethod = "NP" | "COURIER" | "PICKUP";
export type PayMethod = "CARD" | "CASH";

export interface SpecDTO {
  key: string;
  valueUa: string;
  valueEn: string;
}

export interface FinishDTO {
  id: number;
  labelUa: string;
  labelEn: string;
  swatch: string;
}

export interface ReviewDTO {
  id: number;
  author: string;
  rating: number;
  textUa: string;
  textEn: string;
}

export interface ProductDTO {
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
  stockQty: number;
  preorder: boolean;
  warrantyEligible: boolean;
  hasImage: boolean;
  /** Millisecond timestamp of the image's last update, for cache-busting the <img> src. */
  imageVersion: number | null;
  /** Curated related-product ids, in display order. Empty → storefront auto-picks. */
  relatedIds: string[];
  specs: SpecDTO[];
  finishes: FinishDTO[];
  reviews: ReviewDTO[];
}

export interface CategoryDTO {
  id: string;
  nameUa: string;
  nameEn: string;
  /** Blueprint icon key: flush | frames | wc | basin | shower | piping */
  icon: string;
  order: number;
}

export interface BundleItemDTO {
  product: ProductDTO;
}

export interface BundleDTO {
  id: string;
  nameUa: string;
  nameEn: string;
  descUa: string;
  descEn: string;
  price: number;
  items: BundleItemDTO[];
}

export interface StoreDTO {
  id: number;
  cityUa: string;
  cityEn: string;
  name: string;
  addr: string;
  phone: string;
  hoursUa: string;
  hoursEn: string;
}

export interface PromoCodeDTO {
  code: string;
  rate: number;
  active: boolean;
}

export interface CartLine {
  id: string;
  finish: number | null;
  qty: number;
}

export interface OrderItemDTO {
  productId: string | null;
  nameSnap: string;
  catSnap: string;
  finishSnap: string | null;
  unitPrice: number;
  qty: number;
}

export interface OrderDTO {
  no: string;
  createdAt: string;
  status: number;
  name: string;
  phone: string;
  email: string | null;
  city: string | null;
  ship: ShipMethod;
  subtotal: number;
  discount: number;
  deliveryCost: number;
  total: number;
  promoCode: string | null;
  items: OrderItemDTO[];
}

export interface WarrantyRegistrationDTO {
  no: string;
  productLabel: string;
  serial: string;
  purchaseDate: string | null;
  name: string;
  email: string;
  dealer: string | null;
  createdAt: string;
}
