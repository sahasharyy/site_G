import { headers } from "next/headers";
import { NotFoundView, localeOfPath } from "@/components/not-found-view";

/**
 * A product, category or page under a valid locale that does not exist. Shown
 * inside the storefront layout, so the cart, the language switch and the
 * footer are still there. Not-found pages are not handed params; the proxy's
 * x-pathname header says which language was asked for.
 */
export default async function LocaleNotFound() {
  return <NotFoundView locale={localeOfPath((await headers()).get("x-pathname"))} />;
}
