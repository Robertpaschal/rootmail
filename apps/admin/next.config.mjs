import { fileURLToPath } from "node:url";
import { securityHeaders } from "@rootmail/design/security-headers";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  reactStrictMode: true,
  poweredByHeader: false,
  // @rootmail/design ships raw TS (tokens, preset, the line) — Next must transpile it.
  transpilePackages: ["@rootmail/design"],
  // Staff pages are never indexed, whatever the page itself says.
  async headers() {
    return [{ source: "/:path*", headers: [...securityHeaders, { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }] }];
  },
  experimental: {
    optimizePackageImports: ["@rootmail/design"],
  },
};

export default nextConfig;
