/**
 * The response headers every Rootmail web app sends, in one place.
 *
 * No `form-action` here: Chrome applies it to redirects after a form post, which
 * would stop sign-in through Google or a company's own identity provider.
 */
export const securityHeaders = [
  // Always HTTPS for a year. Not for subdomains: customers' tracking hosts are not ours to decide.
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Nobody else may show our pages inside theirs and collect clicks meant for us.
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'; object-src 'none'" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

/** Next.js `headers()` for an app with nothing else to add. */
export const withSecurityHeaders = async () => [{ source: "/:path*", headers: securityHeaders }];
