import { fileURLToPath } from "node:url";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  reactStrictMode: true,
  poweredByHeader: false,
  // Every docs page also answers as Markdown at its own address plus ".md".
  rewrites: async () => [{ source: "/docs/:slug.md", destination: "/docs-md/:slug" }],
  // @rootmail/docs ships raw TS (the shared docs content) — Next must transpile it.
  transpilePackages: ["@rootmail/docs", "@rootmail/design"],
};

export default nextConfig;
