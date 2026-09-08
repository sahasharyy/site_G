import { NextResponse, type NextRequest } from "next/server";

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
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
