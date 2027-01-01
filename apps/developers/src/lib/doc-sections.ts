import type { DocBlock, DocPage } from "@rootmail/docs";

/**
 * Each docs section takes its own colour, the way each homepage section and
 * each dashboard menu group does, so a developer can tell where they are in
 * the reference before reading the title. The grounds are the dashboard's
 * (Send peach, People sky, Results sage, Developers lavender), so the two
 * places that document the same product agree on colour too.
 */
export type Ground = "brass" | "lavender" | "blush" | "sky" | "sage" | "linen";

export const SECTION_META: Record<string, { ground: Ground; line: string }> = {
  "Getting started": { ground: "brass", line: "A key and your first send." },
  "Core concepts": { ground: "lavender", line: "The rules every endpoint follows." },
  Sending: { ground: "blush", line: "Messages, templates, senders and the suppression list." },
  Audience: { ground: "sky", line: "The people you email and how they arrive." },
  Marketing: { ground: "blush", line: "Campaigns, sequences and the replies that come back." },
  Platform: { ground: "sage", line: "Client domains, webhooks, proof and the assistant." },
  Tooling: { ground: "linen", line: "The Node SDK, moving over from another sender, and the CLI to come." },
};

export function groundFor(label?: string): Ground {
  return (label && SECTION_META[label]?.ground) || "linen";
}

function textOf(block: DocBlock): string {
  switch (block.kind) {
    case "heading":
      return block.text;
    case "prose":
    case "callout":
      return block.content.map((r) => (typeof r === "string" ? r : Object.values(r)[0])).join(" ");
    case "list":
      return block.items.flat().map((r) => (typeof r === "string" ? r : Object.values(r)[0])).join(" ");
    case "code":
      return block.code;
    case "endpoint":
      return `${block.path} ${block.summary}`;
    case "params":
      return block.rows.map((r) => `${r.name} ${r.type}`).join(" ");
  }
}

/** How many endpoints these pages cover. One shown twice, or on two pages, is still one. */
export function endpointCount(pages: DocPage[]): number {
  return new Set(pages.flatMap((p) => p.blocks.flatMap((b) => (b.kind === "endpoint" ? [`${b.method} ${b.path.split("?")[0]}`] : [])))).size;
}

/** Facts shown under a page title: reading time and how many endpoints it covers. */
export function pageFacts(page: DocPage): { minutes: number; endpoints: number; samples: number } {
  const words = page.blocks.map(textOf).join(" ").split(/\s+/).filter(Boolean).length;
  return {
    minutes: Math.max(1, Math.round(words / 200)),
    endpoints: endpointCount([page]),
    samples: page.blocks.filter((b) => b.kind === "code").length,
  };
}
