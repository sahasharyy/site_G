import { dictionary, localePath, type Locale } from "@/lib/locale";

/**
 * The article / name search, as a plain GET form to the catalogue.
 *
 * No JavaScript: submitting it is a navigation to `/<locale>/catalog?q=…`,
 * which is a shareable URL like every other catalogue state. Used on the home
 * page, above every listing, and on the not-found page, which is the one page
 * most in need of a way forward.
 */
export function SearchBox({
  locale,
  defaultValue = "",
  maxWidth = 460,
}: {
  locale: Locale;
  defaultValue?: string;
  maxWidth?: number;
}) {
  const t = dictionary(locale);
  return (
    <form action={localePath(locale, "catalog")} method="get" role="search" style={{ display: "flex", gap: 0, maxWidth }}>
      <input
        className="input"
        type="search"
        name="q"
        defaultValue={defaultValue}
        placeholder={t.searchPlaceholder}
        aria-label={t.search}
        style={{ flex: 1, borderRight: 0, minWidth: 0 }}
      />
      <button type="submit" className="btn btn-secondary">
        {t.search}
      </button>
    </form>
  );
}
