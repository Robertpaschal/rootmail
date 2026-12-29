import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/docs-md/"] },
    sitemap: "https://developers.rootmail.io/sitemap.xml",
  };
}
