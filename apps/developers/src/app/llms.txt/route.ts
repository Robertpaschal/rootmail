import { DOCS } from "@rootmail/docs";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

/** The docs index for AI assistants and coding tools (llmstxt.org), from the
 *  same titles and summaries the docs show. */
export function GET() {
  const body = [
    "# rootmail developers",
    `> ${SITE.description}`,
    "The API base URL is https://api.rootmail.io. Every docs page is also plain Markdown: add `.md` to its address. The whole reference in one file: https://developers.rootmail.io/llms-full.txt",
    ...DOCS.map((s) => [`## ${s.label}`, "", ...s.pages.map((p) => `- [${p.title}](https://developers.rootmail.io/docs/${p.slug}.md): ${p.summary}`)].join("\n")),
    "## About\n\n- [rootmail](https://rootmail.io): the product\n- [Pricing](https://rootmail.io/pricing): plans and limits",
  ].join("\n\n");
  return new Response(`${body}\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
