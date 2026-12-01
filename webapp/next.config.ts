import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * The bare root has no language of its own, so it sends visitors to the
   * canonical one. This is a fixed redirect to a fixed prefix — it does not
   * look at Accept-Language or geolocation, which CLAUDE.md forbids because
   * bouncing a crawler to a URL it did not ask for is how a site falls out of
   * an index.
   */
  async redirects() {
    return [{ source: "/", destination: "/uk", permanent: true }];
  },

  // Emit .next/standalone with a minimal server + traced node_modules, so the
  // Docker runtime image doesn't need a full `npm install`.
  output: "standalone",

  // Which framework serves the site is nobody's business (QA M7).
  poweredByHeader: false,

  /**
   * Security headers on every response (QA M7 — there were none).
   *
   * No full script CSP: Next's runtime and the GA4 tag are inline scripts, and
   * a policy that has to allow 'unsafe-inline' protects little. What these do
   * protect is concrete: no page can be framed (the admin panel's buttons,
   * including erasing personal data, could otherwise be clickjacked), forms
   * post only here, a <base> cannot be injected, MIME types are not guessed,
   * and other sites see only the origin in Referer — never a path with a
   * request number in it. HSTS belongs to the TLS terminator in front.
   */
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },

  // Two root layouts (storefront, admin) and no app-wide one: unmatched URLs
  // need src/app/global-not-found.tsx, or Next serves its own English 404.
  experimental: {
    globalNotFound: true,
    // The proxy (src/proxy.ts) sees every request, and Next buffers at most
    // this much of a body for it — 10 MB by default, past which the body the
    // route receives is cut short. A price list over 10 MB then failed with
    // "file" although the import route allows 25 MB (penetration test of the
    // deployment kit). The route's 25 MiB plus the multipart envelope, the same
    // ceiling Caddy enforces in front (deploy/Caddyfile). Server Actions keep
    // their own 1 MB limit.
    proxyClientMaxBodySize: "26mb",
  },
};

export default nextConfig;
