import { useCart, keyOfLine } from "@/context/cart-context";
import { useCatalog } from "@/context/catalog-context";
import { effPrice } from "@/lib/pricing";
import type { CartLine } from "@/lib/types";
import type { ProductDTO } from "@/lib/types";

export interface ResolvedCartLine {
  line: CartLine;
  key: string;
  product: ProductDTO;
  unitPrice: number;
  lineTotal: number;
}

export function useCartLines(): { lines: ResolvedCartLine[]; subtotal: number } {
  const cart = useCart();
  const { productById } = useCatalog();

  const lines = cart.lines
    .map((line) => {
      const product = productById.get(line.id);
      if (!product) return null;
      const unitPrice = effPrice(product);
      return { line, key: keyOfLine(line), product, unitPrice, lineTotal: unitPrice * line.qty };
    })
    .filter((x): x is ResolvedCartLine => x !== null);

  const subtotal = lines.reduce((a, l) => a + l.lineTotal, 0);

  return { lines, subtotal };
}
