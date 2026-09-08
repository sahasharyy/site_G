import { NextResponse, type NextRequest } from "next/server";
import { FLASH_COOKIE, FLASH_HEADER } from "@/lib/cart/flash";

/**
 * Exposes the current path to server components.
 *
 * A server component cannot read the pathname, and the language switcher needs
 * it: switching from a product page must land on that product page in the other
 * language, not on the home page. The alternative — a client component using
 * usePathname — would ship JavaScript to every storefront page for a set of
 * links, and would put the switcher's correctness behind hydration.
 *
 * This proxy does **not** look at Accept-Language or geolocation and does not
 * redirect. The language is decided by the path prefix and nothing else
 * (CLAUDE.md, "Інваріанти мов").
 */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-pathname", request.nextUrl.pathname);
  headers.set("x-search", request.nextUrl.search);

  // The request form's flash — validation errors and what the customer typed —
  // is read here and removed. It has to happen in the proxy: Next forbids
  // setting or deleting a cookie while a Server Component renders, so the page
  // that shows the errors cannot be the thing that clears them. Passing the
  // value on as a request header and dropping the cookie from the response
  // gives read-once semantics at the only point where the response can still
  // be changed.
  const flash = request.cookies.get(FLASH_COOKIE)?.value;
  if (flash) headers.set(FLASH_HEADER, flash);
  // Never let a client-supplied header of this name through: without this, a
  // request could hand the page its own "errors" to render.
  else headers.delete(FLASH_HEADER);

  const response = NextResponse.next({ request: { headers } });
  if (flash) response.cookies.delete(FLASH_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
