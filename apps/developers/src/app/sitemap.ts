import type { MetadataRoute } from "next";
import { ALL_PAGES } from "@rootmail/docs";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://developers.rootmail.io";
  return [
    { url: base, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/docs`, changeFrequency: "weekly", priority: 0.9 },
    ...ALL_PAGES.map((page) => ({
      url: `${base}/docs/${page.slug}`,
      changeFrequency: "monthly" as const,
      priority: page.slug === "quickstart" ? 0.9 : 0.7,
    })),
  ];
}
