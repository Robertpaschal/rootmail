import { fileURLToPath } from "node:url";
import { withSecurityHeaders } from "@rootmail/design/security-headers";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  outputFileTracingRoot: fileURLToPath(new URL("../../", import.meta.url)),
  reactStrictMode: true,
  poweredByHeader: false,
  headers: withSecurityHeaders,
  // Metadata goes in the <head> of the first byte for every visitor, not
  // streamed into the body after it: link previews, Lighthouse and older
  // crawlers read only the head. Every page here has static metadata (one
  // public page looks up its list), so nothing waits on it.
  htmlLimitedBots: /.*/,
  // @rootmail/docs ships raw TS (the shared docs content) — Next must transpile it.
  // @rootmail/core is here for ONE leaf subpath, `@rootmail/core/email-motion`,
  // which the studio serializer needs on the client. Import only leaf subpaths
  // that are dependency-free; the package root pulls in env, Redis and BullMQ.
  transpilePackages: ["@rootmail/docs", "@rootmail/core", "@rootmail/design"],
  // Old addresses that moved. They redirect here, before any page renders:
  // as server-component redirects inside the app layout they crashed in the
  // browser with "Application error" instead of moving on.
  async redirects() {
    return [
      { source: "/compose", destination: "/messages/new", permanent: false },
      { source: "/test-inbox", destination: "/testing", permanent: false },
      { source: "/lists", destination: "/contacts?tab=audiences", permanent: false },
      { source: "/assets", destination: "/templates", permanent: false },
      { source: "/roles", destination: "/members?tab=roles", permanent: false },
      { source: "/import", destination: "/contacts?add=import", permanent: false },
      { source: "/settings/sso", destination: "/members?tab=sso", permanent: false },
      // One screen for choosing a plan; these were four. Old emails link to them.
      { source: "/billing", has: [{ type: "query", key: "tab", value: "plans" }], destination: "/billing/change", permanent: false },
      { source: "/billing/addons", has: [{ type: "query", key: "focus", value: "sso_scim" }], destination: "/billing/change?extra=sso_scim", permanent: false },
      { source: "/billing/addons", has: [{ type: "query", key: "focus", value: "proof_exports" }], destination: "/billing/change?extra=compliance", permanent: false },
      { source: "/billing/addons", has: [{ type: "query", key: "focus", value: "ai_credit_pack" }], destination: "/billing/change?extra=assistant_pack", permanent: false },
      { source: "/billing/:old(transactional|marketing|platform|addons|wings)", destination: "/billing/change", permanent: false },
    ];
  },
  experimental: {
    // Avatar uploads pass through a Server Action (browser → action → API). The
    // default Server Action body limit is 1MB; bump it so a ~2MB image fits.
    serverActions: { bodySizeLimit: "3mb" },
  },
};

export default nextConfig;
