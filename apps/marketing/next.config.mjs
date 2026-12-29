import { fileURLToPath } from "node:url";
import { withSecurityHeaders } from "@rootmail/design/security-headers";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  reactStrictMode: true,
  poweredByHeader: false,
  headers: withSecurityHeaders,
  // @rootmail/design ships raw TS (tokens, preset, the line) — Next must transpile it.
  transpilePackages: ["@rootmail/core", "@rootmail/design"],
};

export default nextConfig;
