import { ALL_PAGES, getPage, pageMarkdown } from "@rootmail/docs";

export const dynamic = "force-static";
export const dynamicParams = false;

export const generateStaticParams = () => ALL_PAGES.map((p) => ({ slug: p.slug }));

/** One docs page as Markdown, served at /docs/<slug>.md (next.config.mjs). The
 *  HTML page is the one search engines should list, so this names it. */
export async function GET(_: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = getPage(slug);
  if (!page) return new Response("Not found\n", { status: 404 });
  return new Response(pageMarkdown(page), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      link: `<https://developers.rootmail.io/docs/${slug}>; rel="canonical"`,
    },
  });
}
