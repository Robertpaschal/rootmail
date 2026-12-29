import type { DocBlock, DocPage, Inline } from "./types";

// The same docs as plain Markdown, for readers that run no page: AI assistants,
// coding tools, `curl`. Built from the one content tree, so it can't drift from
// what the site shows.

const DOCS_URL = "https://developers.rootmail.io/docs";

/** In-docs links are written as bare slugs ("webhooks", "sdk#install"). */
const absolute = (href: string) => (/^(https?:|mailto:)/.test(href) ? href : `${DOCS_URL}/${href.replace(/^\/?(docs\/)?/, "")}`);

const inline = (runs: Inline[]) =>
  runs
    .map((r) => {
      if (typeof r === "string") return r;
      if ("code" in r) return `\`${r.code}\``;
      if ("strong" in r) return `**${r.strong}**`;
      return `[${r.link}](${absolute(r.href)})`;
    })
    .join("");

const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

function block(b: DocBlock): string {
  switch (b.kind) {
    case "heading":
      return `## ${b.text}`;
    case "prose":
      return inline(b.content);
    case "code":
      return `${b.label ? `${b.label}:\n\n` : ""}\`\`\`${b.lang}\n${b.code}\n\`\`\``;
    case "endpoint":
      return `### \`${b.method} ${b.path}\`\n\n${b.summary}`;
    case "params":
      return [
        ...(b.title ? [`**${b.title}**`, ""] : []),
        "| Name | Type | Required | Description |",
        "| --- | --- | --- | --- |",
        ...b.rows.map((r) => `| \`${cell(r.name)}\` | ${cell(r.type)} | ${r.required ? "yes" : "no"} | ${cell(inline(r.desc))} |`),
      ].join("\n");
    case "list":
      return b.items.map((item, i) => `${b.ordered ? `${i + 1}.` : "-"} ${inline(item)}`).join("\n");
    case "callout":
      return `> ${inline(b.content)}`;
  }
}

/** One docs page as Markdown, title and summary first. */
export function pageMarkdown(page: DocPage): string {
  return [`# ${page.title}`, page.summary, `Source: ${DOCS_URL}/${page.slug}`, ...page.blocks.map(block)].join("\n\n") + "\n";
}
