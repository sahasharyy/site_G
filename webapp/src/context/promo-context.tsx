"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

interface PromoContextValue {
  code: string | null;
  rate: number;
  input: string;
  error: boolean;
  setInput: (v: string) => void;
  apply: () => Promise<void>;
  clear: () => void;
}

const PromoContext = createContext<PromoContextValue | null>(null);

export function PromoProvider({ children }: { children: ReactNode }) {
  const [code, setCode] = useState<string | null>(null);
  const [rate, setRate] = useState(0);
  const [input, setInput] = useState("");
  const [error, setError] = useState(false);

  const apply = useCallback(async () => {
    const value = input.trim();
    if (!value) return;
    try {
      const res = await fetch("/api/promo/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: value }),
      });
      const data = await res.json();
      if (data.valid) {
        setCode(data.code);
        setRate(data.rate);
        setError(false);
      } else {
        setCode(null);
        setRate(0);
        setError(true);
      }
    } catch {
      setCode(null);
      setRate(0);
      setError(true);
    }
  }, [input]);

  const clear = useCallback(() => {
    setCode(null);
    setRate(0);
    setInput("");
    setError(false);
  }, []);

  return (
    <PromoContext.Provider value={{ code, rate, input, error, setInput, apply, clear }}>
      {children}
    </PromoContext.Provider>
  );
}

export function usePromo(): PromoContextValue {
  const ctx = useContext(PromoContext);
  if (!ctx) throw new Error("usePromo must be used within PromoProvider");
  return ctx;
}
