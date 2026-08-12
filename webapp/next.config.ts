import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Emit .next/standalone with a minimal server + traced node_modules, so the
  // Docker runtime image doesn't need a full `npm install`.
  output: "standalone",
};

export default nextConfig;
