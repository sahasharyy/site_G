"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const STORAGE_KEY = "geberit_recent";
const MAX_RECENT = 6;

interface RecentContextValue {
  recent: string[];
  add: (q: string) => void;
}

const RecentContext = createContext<RecentContextValue | null>(null);

export function RecentProvider({ children }: { children: ReactNode }) {
  const [recent, setRecent] = useState<string[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      // SSR-safe hydration: default state renders on the server, real state syncs on mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setRecent(saved);
    } catch {
      // ignore
    }
    loaded.current = true;
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(recent));
    } catch {
      // ignore
    }
  }, [recent]);

  const add = useCallback((q: string) => {
    const query = (q || "").trim();
    if (!query) return;
    setRecent((prev) => [query, ...prev.filter((x) => x.toLowerCase() !== query.toLowerCase())].slice(0, MAX_RECENT));
  }, []);

  return <RecentContext.Provider value={{ recent, add }}>{children}</RecentContext.Provider>;
}

export function useRecent(): RecentContextValue {
  const ctx = useContext(RecentContext);
  if (!ctx) throw new Error("useRecent must be used within RecentProvider");
  return ctx;
}
