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

  // Two root layouts (storefront, admin) and no app-wide one: unmatched URLs
  // need src/app/global-not-found.tsx, or Next serves its own English 404.
  experimental: {
    globalNotFound: true,
  },
};

export default nextConfig;
