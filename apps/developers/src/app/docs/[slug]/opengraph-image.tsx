import { ALL_PAGES, getPage, sectionOf } from "@rootmail/docs";
import { OG_SIZE, ogCard } from "@/lib/og";
import { groundFor } from "@/lib/doc-sections";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "A page of the rootmail developer documentation";

export function generateStaticParams() {
  return ALL_PAGES.map((p) => ({ slug: p.slug }));
}

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getPage(slug);
  const section = sectionOf(slug);
  const endpoint = page?.blocks.find((b) => b.kind === "endpoint");
  return ogCard({
    kicker: section ? `Docs · ${section.label}` : "Docs",
    title: page?.title ?? "Documentation",
    line: page?.summary,
    code: endpoint && endpoint.kind === "endpoint" ? endpoint.path : undefined,
    method: endpoint && endpoint.kind === "endpoint" ? endpoint.method : undefined,
    ground: groundFor(section?.label),
  });
}
