/**
 * Cross-site writes to the admin API are refused (QA M8).
 *
 * QA created an OWNER account through /api/admin/users with the owner's
 * cookie, a foreign Origin and a text/plain body — a request a browser sends
 * cross-site without a preflight. Today SameSite=Lax keeps the cookie off it;
 * that was the only line of defence. This is a second one, independent of
 * cookie attributes:
 *
 *  - a write whose Origin is not this site, or that the browser marks
 *    Sec-Fetch-Site: cross-site, is refused (403);
 *  - a write with a body must be JSON (415), which a cross-site page cannot
 *    send without a preflight this site never answers.
 *
 * "This site" is the request's own Host, or SITE_URL's — a reverse proxy that
 * rewrites Host must not lock the owner out of their own panel. A request with
 * no Origin at all is not a browser's cross-site request, and is let through.
 */

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

export type OriginVerdict = { ok: true } | { ok: false; status: 403 | 415; reason: string };

export function checkAdminWrite(input: {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  host: string | null;
  siteUrl: string | undefined;
  contentType: string | null;
  contentLength: string | null;
  /** The one admin endpoint a plain HTML form posts to: the import upload. */
  multipartAllowed?: boolean;
}): OriginVerdict {
  if (SAFE.has(input.method.toUpperCase())) return { ok: true };

  if (input.secFetchSite === "cross-site") return { ok: false, status: 403, reason: "cross-site request" };

  if (input.origin) {
    let originHost: string;
    try {
      originHost = new URL(input.origin).host;
    } catch {
      return { ok: false, status: 403, reason: "unreadable Origin" };
    }
    const ours = new Set<string>();
    if (input.host) ours.add(input.host);
    if (input.siteUrl) {
      try {
        ours.add(new URL(input.siteUrl).host);
      } catch {
        /* a malformed SITE_URL adds nothing */
      }
    }
    if (!ours.has(originHost)) return { ok: false, status: 403, reason: "foreign Origin" };
  }

  const hasBody = input.contentLength !== null && input.contentLength !== "0";
  const isJson = /^application\/json\b/i.test(input.contentType ?? "");
  const isMultipart = input.multipartAllowed === true && /^multipart\/form-data\b/i.test(input.contentType ?? "");
  if (hasBody && !isJson && !isMultipart) {
    return { ok: false, status: 415, reason: "the admin API takes JSON" };
  }
  return { ok: true };
}
