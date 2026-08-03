"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { CartLine } from "@/lib/types";

const STORAGE_KEY = "geberit_cart";

export function keyOfLine(l: Pick<CartLine, "id" | "finish">): string {
  return l.id + (l.finish != null ? "#" + l.finish : "");
}

interface CartContextValue {
  lines: CartLine[];
  count: number;
  add: (id: string, qty: number, finish: number | null) => void;
  setQty: (key: string, qty: number) => void;
  remove: (key: string) => void;
  clear: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      // SSR-safe hydration: default state renders on the server, real state syncs on mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setLines(saved);
    } catch {
      // ignore
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
    } catch {
      // ignore
    }
  }, [lines]);

  const add = useCallback((id: string, qty: number, finish: number | null) => {
    setLines((prev) => {
      const next = prev.slice();
      const i = next.findIndex((l) => l.id === id && (l.finish ?? null) === (finish ?? null));
      if (i >= 0) next[i] = { ...next[i], qty: next[i].qty + qty };
      else next.push({ id, finish, qty });
      return next;
    });
  }, []);

  const setQty = useCallback((key: string, qty: number) => {
    setLines((prev) => {
      if (qty <= 0) return prev.filter((l) => keyOfLine(l) !== key);
      return prev.map((l) => (keyOfLine(l) === key ? { ...l, qty } : l));
    });
  }, []);

  const remove = useCallback((key: string) => {
    setLines((prev) => prev.filter((l) => keyOfLine(l) !== key));
  }, []);

  const clear = useCallback(() => setLines([]), []);

  const count = lines.reduce((a, l) => a + l.qty, 0);

  return (
    <CartContext.Provider value={{ lines, count, add, setQty, remove, clear }}>{children}</CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
