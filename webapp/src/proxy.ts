import { NextResponse, type NextRequest } from "next/server";
import { FLASH_COOKIE, FLASH_HEADER } from "@/lib/cart/flash";
import { ADMIN_SESSION_HEADER } from "@/lib/admin-headers";
import { ADMIN_COOKIE } from "@/lib/admin-auth";
import { readSession } from "@/lib/admin-session";
import { prisma } from "@/lib/db";
import { notFoundRewritePath, storefrontMiss } from "@/lib/storefront-404";
import { checkAdminWrite } from "@/lib/admin-origin";

/**
 * Runs before every request.
 *
 * Two jobs: exposing the current path to server components, and **guarding the
 * admin panel**.
 *
 * The guard lives here rather than in each route because CLAUDE.md requires it
 * ("Захист /admin і /api/admin реалізується в middleware, а не поточково в
 * маршрутах. Новий маршрут має бути захищений за замовчуванням"), and because
 * per-route guards fail the way this codebase already demonstrated: a route is
 * added, the guard is forgotten, and nothing complains. Here the default for a
 * new path under /admin or /api/admin is closed, and opening one is a
 * deliberate edit to the list below.
 *
 * The session is resolved against the database, not merely verified as a
 * signature, so a **revoked session stops working on the very next request**
 * rather than when its token would have expired.
 */

/**
 * The only paths under the guarded prefixes that an anonymous caller may reach.
 *
 * Deliberately exact matches, not prefixes: `startsWith("/admin/login")` would
 * also admit `/admin/login-something-else`, which is the sort of near-miss that
 * makes an allow-list worthless.
 */
const PUBLIC_ADMIN_PATHS = new Set(["/admin/login", "/api/admin/login"]);

function isGuarded(pathname: string): boolean {
  if (PUBLIC_ADMIN_PATHS.has(pathname)) return false;
  return (
    pathname === "/admin" ||
    pathname.startsWith("/admin/") ||
    pathname === "/api/admin" ||
    pathname.startsWith("/api/admin/")
  );
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const headers = new Headers(request.headers);
  headers.set("x-pathname", pathname);
  headers.set("x-search", request.nextUrl.search);

  // Never let a client supply either of the headers this proxy sets: without
  // these deletions a request could simply announce its own admin session.
  headers.delete(ADMIN_SESSION_HEADER);
  headers.delete(FLASH_HEADER);

  // The request form's flash — validation errors and what the customer typed —
  // is read here and removed. It has to happen in the proxy: Next forbids
  // setting or deleting a cookie while a Server Component renders, so the page
  // that shows the errors cannot be the thing that clears them.
  const flash = request.cookies.get(FLASH_COOKIE)?.value;
  if (flash) headers.set(FLASH_HEADER, flash);

  // Before the session check, and including the public login route: a
  // cross-site write is refused whoever the cookie belongs to (QA M8).
  if (pathname === "/api/admin" || pathname.startsWith("/api/admin/")) {
    const verdict = checkAdminWrite({
      method: request.method,
      origin: request.headers.get("origin"),
      secFetchSite: request.headers.get("sec-fetch-site"),
      host: request.headers.get("host"),
      siteUrl: process.env.SITE_URL,
      contentType: request.headers.get("content-type"),
      contentLength: request.headers.get("content-length"),
      // Origin and Sec-Fetch-Site still apply: a cross-site form is refused.
      multipartAllowed: pathname === "/api/admin/imports",
    });
    if (!verdict.ok) return NextResponse.json({ error: verdict.reason }, { status: verdict.status });
  }

  if (isGuarded(pathname)) {
    const session = await readSession(prisma, request.cookies.get(ADMIN_COOKIE)?.value);

    if (!session) {
      // An API answers 401 and a page redirects to the login form. Sending JSON
      // to a browser navigation, or HTML to a fetch, is unhelpful in both
      // directions.
      if (pathname.startsWith("/api/")) {
        return NextResponse.json({ error: "unauthorized" }, { status: 401 });
      }
      const login = new URL("/admin/login", request.url);
      // Where they were headed, so signing in resumes it rather than dumping
      // them on the dashboard. Only the path — never an absolute URL, which
      // would make this an open redirect.
      login.searchParams.set("next", `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(login);
    }

    // Pass the validated session on so pages need not look it up again.
    headers.set(ADMIN_SESSION_HEADER, JSON.stringify(session));
  }

  // A missing product, category or language: rendered by global-not-found on
  // the server, not left to JavaScript (see storefront-404.ts). The original
  // path stays in x-pathname, so the page knows which language to answer in.
  const missIn = isGuarded(pathname) ? null : await storefrontMiss(prisma, pathname);
  const response = missIn
    ? NextResponse.rewrite(new URL(notFoundRewritePath(missIn), request.url), { request: { headers } })
    : NextResponse.next({ request: { headers } });
  if (flash) response.cookies.delete(FLASH_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
