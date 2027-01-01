import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts } from "@rootmail/design/share";
import { getPublicArticle, staticArticleSlugs } from "@/lib/blog";
// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'A post on the rootmail blog';

export function generateStaticParams() {
  return staticArticleSlugs().map((slug) => ({ slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = await getPublicArticle(decodeURIComponent(slug)).catch(() => null);
  return new ImageResponse(
    pageCard({ kicker: "From the rootmail blog", lead: article?.title ?? "The rootmail blog", tone: "blush", domain: "rootmail.io/blog" }),
    { ...SHARE_SIZE, fonts: shareFonts() },
  );
}
