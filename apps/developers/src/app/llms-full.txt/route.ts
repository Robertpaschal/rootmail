import { ALL_PAGES, pageMarkdown } from "@rootmail/docs";

export const dynamic = "force-static";

/** Every docs page as Markdown, in reading order, in one file. */
export function GET() {
  return new Response(ALL_PAGES.map(pageMarkdown).join("\n---\n\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
