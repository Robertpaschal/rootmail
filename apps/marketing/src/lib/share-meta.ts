import type { Metadata } from "next";

/**
 * Next replaces a parent's `openGraph` and `twitter` wholesale only when a
 * page sets its own, so a page with just a title and description shares the
 * home page's title in every chat. This gives each page its own: the same
 * title the tab shows, its own description, and its own address. The picture
 * comes from the page's opengraph-image file (a drawn .tsx, or a .png photographed from the page itself).
 */
export function withShare(meta: Metadata & { title: string; description: string }, path: string): Metadata {
  const title = `${meta.title} · rootmail`;
  // Next doesn't hand a folder's picture down to the pages inside it once they
  // set their own openGraph, so the legal pages name theirs.
  const images = path.startsWith("/legal/") ? [{ url: "/legal/opengraph-image", width: 1200, height: 630, alt: "rootmail legal" }] : undefined;
  return {
    ...meta,
    openGraph: { type: "website", siteName: "rootmail", title, description: meta.description, url: path, ...(images && { images }) },
    twitter: { card: "summary_large_image", title, description: meta.description, ...(images && { images }) },
  };
}
