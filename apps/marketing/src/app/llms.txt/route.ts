import { getPublicBlog, isArticle } from "@/lib/blog";
import { PAGES, SITE } from "@/lib/site";

export const revalidate = 3600;

/** What this site is and where things are, for AI assistants (llmstxt.org).
 *  Each line is the page's own title and description, so there is one place to
 *  change the words. */
export async function GET() {
  const line = (title: string, path: string, description: string) => `- [${title}](https://rootmail.io${path}): ${description}`;
  const posts = (await getPublicBlog()).filter(isArticle);
  const body = [
    "# rootmail",
    `> ${SITE.description}`,
    ["## Pages", "", line(PAGES.pricing.title, "/pricing", PAGES.pricing.description), line(PAGES.check.title, "/check", PAGES.check.description), line(PAGES.proof.title, "/proof", PAGES.proof.description), line(PAGES.about.title, "/about", PAGES.about.description), line(PAGES.changelog.title, "/changelog", PAGES.changelog.description)].join("\n"),
    ["## Developers", "", "- [Documentation](https://developers.rootmail.io/llms.txt): the API reference, page by page"].join("\n"),
    ["## Blog", "", ...posts.map((p) => line(p.title, `/blog/${encodeURIComponent(p.slug)}`, p.description))].join("\n"),
  ].join("\n\n");
  return new Response(`${body}\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
