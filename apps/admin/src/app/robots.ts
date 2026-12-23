import type { MetadataRoute } from "next";

/** The staff console is never indexed, not even its sign-in page. */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", disallow: "/" }] };
}
