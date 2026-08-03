"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const STORAGE_KEY = "geberit_my_orders";
const MAX_STORED = 30;

interface MyOrdersContextValue {
  orderNos: string[];
  add: (no: string) => void;
}

const MyOrdersContext = createContext<MyOrdersContextValue | null>(null);

export function MyOrdersProvider({ children }: { children: ReactNode }) {
  const [orderNos, setOrderNos] = useState<string[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      // SSR-safe hydration: default state renders on the server, real state syncs on mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setOrderNos(saved);
    } catch {
      // ignore
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(orderNos));
    } catch {
      // ignore
    }
  }, [orderNos]);

  const add = useCallback((no: string) => {
    setOrderNos((prev) => [no, ...prev.filter((x) => x !== no)].slice(0, MAX_STORED));
  }, []);

  return <MyOrdersContext.Provider value={{ orderNos, add }}>{children}</MyOrdersContext.Provider>;
}

export function useMyOrders(): MyOrdersContextValue {
  const ctx = useContext(MyOrdersContext);
  if (!ctx) throw new Error("useMyOrders must be used within MyOrdersProvider");
  return ctx;
}
