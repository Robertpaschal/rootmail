// The docs content model — framework-agnostic data. Both the developers site
// and the in-app dashboard docs render this same tree with their own components,
// so the two can never drift. No React here on purpose.

export type HttpMethod = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

/** A rich text run: plain string, or a marked span. `code` = inline mono,
 * `strong` = bold, `link` = anchor with href. Renderers map these to spans. */
export type Inline =
  | string
  | { code: string }
  | { strong: string }
  | { link: string; href: string };

export type DocBlock =
  /** A sub-heading within a page; `id` anchors the on-page table of contents. */
  | { kind: "heading"; text: string; id: string }
  /** A paragraph of rich text. */
  | { kind: "prose"; content: Inline[] }
  /** A fenced code sample with a language tag + filename/label. */
  | { kind: "code"; lang: string; label?: string; code: string }
  /** One API endpoint: method, path, one-line purpose. */
  | { kind: "endpoint"; method: HttpMethod; path: string; summary: string }
  /** A parameter / field table. */
  | { kind: "params"; title?: string; rows: ParamRow[] }
  /** A bulleted or numbered list of rich-text items. */
  | { kind: "list"; ordered?: boolean; items: Inline[][] }
  /** A callout box — note / warning / tip. */
  | { kind: "callout"; tone: "note" | "warn" | "tip"; content: Inline[] };

export interface ParamRow {
  name: string;
  type: string;
  required?: boolean;
  desc: Inline[];
}

export interface DocPage {
  slug: string;
  title: string;
  summary: string;
  blocks: DocBlock[];
}

export interface DocSection {
  /** Group label in the sidebar. */
  label: string;
  pages: DocPage[];
}

// --- Tiny authoring helpers so the content file reads cleanly ----------------
export const h = (text: string, id?: string): DocBlock => ({
  kind: "heading",
  text,
  id: id ?? slugify(text),
});
export const p = (...content: Inline[]): DocBlock => ({ kind: "prose", content });
export const code = (lang: string, code: string, label?: string): DocBlock => ({
  kind: "code",
  lang,
  code,
  label,
});
export const endpoint = (method: HttpMethod, path: string, summary: string): DocBlock => ({
  kind: "endpoint",
  method,
  path,
  summary,
});
/**
 * An endpoint with its full request + response JSON, as a small block group
 * (the endpoint line, then labeled JSON samples). Spread it into a page's blocks:
 *   ...reqres("POST", "/v1/messages", "Send an email.", { request: `…`, response: `…` })
 * Renders with the existing endpoint + code renderers — no renderer changes.
 */
export const reqres = (
  method: HttpMethod,
  path: string,
  summary: string,
  opts: { request?: string; response?: string },
): DocBlock[] => [
  endpoint(method, path, summary),
  ...(opts.request ? [code("json", opts.request, "Request body")] : []),
  ...(opts.response ? [code("json", opts.response, "Response")] : []),
];
export const params = (rows: ParamRow[], title?: string): DocBlock => ({ kind: "params", rows, title });
export const list = (items: Inline[][], ordered = false): DocBlock => ({ kind: "list", ordered, items });
export const callout = (tone: "note" | "warn" | "tip", ...content: Inline[]): DocBlock => ({
  kind: "callout",
  tone,
  content,
});
export const c = (code: string) => ({ code });
export const b = (strong: string) => ({ strong });
export const a = (link: string, href: string) => ({ link, href });

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/**
 * A request as you'd type it in a terminal. Every sample in the
 * reference is plain HTTP, so it works from any language. `body` is
 * a JSON object; it is pretty-printed into the -d argument.
 */
export const curl = (
  method: HttpMethod,
  path: string,
  opts: { body?: unknown; label?: string; comment?: string; headers?: string[] } = {},
): DocBlock => {
  const lines: string[] = [];
  if (opts.comment) lines.push(...opts.comment.split("\n").map((l) => `# ${l}`));
  const url = `https://api.rootmail.io${path}`;
  lines.push(method === "GET" ? `curl "${url}" \\` : `curl -X ${method} "${url}" \\`);
  const hdrs = [`-H "Authorization: Bearer $ROOTMAIL_API_KEY"`, ...(opts.headers ?? [])];
  if (opts.body !== undefined) hdrs.push(`-H "Content-Type: application/json"`);
  const json =
    opts.body !== undefined
      ? JSON.stringify(opts.body, null, 2)
          .split("\n")
          .map((l, i) => (i === 0 ? l : `    ${l}`))
          .join("\n")
          .replaceAll("'", "'\\''") // it sits inside single quotes
      : null;
  hdrs.forEach((h, i) => {
    const last = i === hdrs.length - 1 && json === null;
    lines.push(`  ${h}${last ? "" : " \\"}`);
  });
  if (json !== null) lines.push(`  -d '${json}'`);
  return { kind: "code", lang: "bash", code: lines.join("\n"), label: opts.label ?? `${method} ${path}` };
};
