"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { TR, type Lang, type Translations } from "@/lib/i18n";

interface LangContextValue {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: Translations;
}

const LangContext = createContext<LangContextValue | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("ua");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("geberit_lang");
      // SSR-safe hydration: default state renders on the server, real state syncs on mount.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved === "ua" || saved === "en") setLangState(saved);
    } catch {
      // ignore
    }
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem("geberit_lang", l);
    } catch {
      // ignore
    }
  };

  return <LangContext.Provider value={{ lang, setLang, t: TR[lang] }}>{children}</LangContext.Provider>;
}

export function useLang(): LangContextValue {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang must be used within LangProvider");
  return ctx;
}
