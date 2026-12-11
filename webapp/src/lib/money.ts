import type { Lang } from "./i18n";

const NBSP = " ";

export function money(n: number, lang: Lang): string {
  const s = Math.round(n)
    .toLocaleString(lang === "en" ? "en-US" : "uk-UA")
    .replace(/,/g, NBSP)
    .replace(/ /g, NBSP);
  return lang === "en" ? "₴" + s : s + NBSP + "₴";
}
