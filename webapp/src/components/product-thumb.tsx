import { CategoryIcon } from "@/lib/icons";
import type { ProductDTO } from "@/lib/types";

/**
 * Renders a product's uploaded photo (filling its positioned parent) when one
 * exists, otherwise the blueprint category icon. The parent element must be
 * `position: relative` for the image variant to lay out correctly.
 */
export function ProductThumb({
  product,
  iconSize,
  strokeWidth,
  alt,
  fit = "cover",
}: {
  product: Pick<ProductDTO, "id" | "categoryId" | "hasImage" | "imageVersion" | "nameEn" | "nameUa">;
  iconSize: number;
  strokeWidth?: number;
  alt?: string;
  fit?: "cover" | "contain";
}) {
  if (product.hasImage) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/images/${product.id}?v=${product.imageVersion ?? ""}`}
        alt={alt ?? product.nameEn}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: fit }}
      />
    );
  }
  return <CategoryIcon cat={product.categoryId} size={iconSize} strokeWidth={strokeWidth} />;
}
