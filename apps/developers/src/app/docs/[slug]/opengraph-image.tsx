import { ImageResponse } from "next/og";
import { SHARE_SIZE, docCard, shareFonts } from "@rootmail/design/share";
import { ALL_PAGES, getPage, sectionOf } from "@rootmail/docs";
import { groundFor } from "@/lib/doc-sections";
// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'A page of the rootmail developer documentation';

export function generateStaticParams() {
  return ALL_PAGES.map((p) => ({ slug: p.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getPage(slug);
  const section = sectionOf(slug);
  const endpoint = page?.blocks.find((b) => b.kind === "endpoint");
  return new ImageResponse(
    docCard({
      section: section?.label,
      title: page?.title ?? "Documentation",
      summary: page?.summary,
      method: endpoint && endpoint.kind === "endpoint" ? endpoint.method : undefined,
      path: endpoint && endpoint.kind === "endpoint" ? endpoint.path : undefined,
      tone: groundFor(section?.label),
    }),
    { ...SHARE_SIZE, fonts: shareFonts() },
  );
}
