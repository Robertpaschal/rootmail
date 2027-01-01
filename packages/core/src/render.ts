import Handlebars from "handlebars";
import { Errors } from "./errors";

export interface RenderInput {
  subject: string;
  html: string;
  text?: string | null;
  variables?: Record<string, unknown>;
}

export interface RenderOutput {
  subject: string;
  html: string;
  text: string;
}

type Compiled = ReturnType<typeof Handlebars.compile>;

/** Mail written by hand for one person comes through here too, so neither of these may grow for ever. */
function remember<V>(cache: Map<string, V>, key: string, make: () => V): V {
  let value = cache.get(key);
  if (value === undefined) {
    value = make();
    if (cache.size >= 500) cache.clear();
    cache.set(key, value);
  }
  return value;
}
const compiled = new Map<string, Compiled>();
const parsed = new Map<string, Node>();

/** Only the HTML is HTML: escaping a subject or a text part puts &amp; in an inbox and breaks links. */
function compile(part: Part, source: string): Compiled {
  return remember(compiled, `${part === "html" ? "h" : "t"}${source}`, () => {
    assertRenderable({ [part]: source });
    return Handlebars.compile(source, { noEscape: part !== "html" });
  });
}

const PARTS = { subject: "subject", html: "HTML", text: "text version" } as const;
type Part = keyof typeof PARTS;
type Node = Record<string, any>;
const HELPERS = new Set(["if", "unless", "each", "with", "lookup"]);

/** The tree of one source, or a refusal that says where the mistake is. */
function parsePart(part: Part, source: string): Node {
  try {
    return remember(parsed, source, () => Handlebars.parse(source));
  } catch (err) {
    const line = /line (\d+)|- (\d+):\d+/.exec(err instanceof Error ? err.message : "");
    throw Errors.validation(
      `A {{placeholder}} in the ${PARTS[part]} isn't finished${line ? `, on line ${line[1] ?? line[2]}` : ""}. Check that each {{ has its }}, and each {{#if}} its {{/if}}.`,
    );
  }
}

/** Throws a clear refusal for a template that could be saved but never sent. */
export function assertRenderable(input: { subject?: string | null; html?: string | null; text?: string | null }): void {
  for (const part of Object.keys(PARTS) as Part[]) {
    const source = input[part];
    if (!source) continue;
    const visit = (node: Node | null | undefined): void => {
      if (!node) return;
      if (node.type === "PartialStatement" || node.type === "PartialBlockStatement") {
        throw Errors.validation(`{{> ${node.name?.original ?? "…"}}} in the ${PARTS[part]} isn't something a template can use.`);
      }
      const called = node.params && (node.params.length > 0 || node.hash) ? String(node.path?.original) : null;
      if (called && !HELPERS.has(called)) {
        throw Errors.validation(`{{${called} …}} in the ${PARTS[part]} isn't something a template can use. A placeholder is one name, like {{first_name}}.`);
      }
      node.params?.forEach(visit);
      node.body?.forEach(visit);
      visit(node.program);
      visit(node.inverse);
    };
    visit(parsePart(part, source));
  }
}

const valueAt = (path: Node, variables: Record<string, unknown>): unknown =>
  (path.parts as string[]).reduce<unknown>((at, key) => (at == null ? undefined : (at as Record<string, unknown>)[key]), variables);

/**
 * The placeholders that would leave a gap: printed as they are, with nothing to
 * put there. One inside an {{#if}} that isn't taken doesn't count, which is also
 * how a template says what to write instead.
 */
export function missingPlaceholders(
  input: { subject?: string | null; html?: string | null; text?: string | null },
  variables: Record<string, unknown>,
  blank: (value: unknown) => boolean = (v) => v == null,
): string[] {
  const missing = new Set<string>();
  const own = (path: Node) => path?.type === "PathExpression" && !path.data && path.depth === 0 && path.parts.length > 0;
  const visit = (program: Node | null | undefined): void => {
    for (const node of program?.body ?? []) {
      if (node.type === "MustacheStatement" && own(node.path) && node.params.length === 0 && !node.hash) {
        if (blank(valueAt(node.path, variables))) missing.add(node.path.original);
      } else if (node.type === "BlockStatement") {
        const name = node.path.original;
        const subject = node.params[0] ?? node.path;
        if (!own(subject)) continue;
        const value = valueAt(subject, variables);
        const yes = Array.isArray(value) ? value.length > 0 : Boolean(value);
        if (name === "if") visit(yes ? node.program : node.inverse);
        else if (name === "unless") visit(yes ? node.inverse : node.program);
        // each, with and {{#section}} change what a name means inside them.
        else if (!yes) visit(node.inverse);
      }
    }
  };
  for (const part of Object.keys(PARTS) as Part[]) if (input[part]) visit(parsePart(part, input[part]!));
  return [...missing];
}

/** "{{first_name}} and {{plan}}", and how to say what to print when there is none. */
export function describeMissing(names: string[]): { list: string; fallback: string } {
  const quoted = names.map((n) => `{{${n}}}`);
  return {
    list: quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}` : quoted[0]!,
    fallback: `{{#if ${names[0]}}}{{${names[0]}}}{{else}}there{{/if}}`,
  };
}

/**
 * Per-recipient personalization derived from a saved contact: `email`, `name`,
 * `first_name`/`last_name` (split from name), `phone`, plus every custom field
 * the contact carries in `metadata` — so a template's {{placeholders}} fill
 * themselves for each recipient, on every send path (transactional, campaigns,
 * sequences). Spread caller-supplied variables AFTER this so explicit values
 * always win; metadata wins over the derived built-ins (it's the user's data).
 */
export function contactVariables(
  contact:
    | { email?: string | null; name?: string | null; phone?: string | null; metadata?: Record<string, unknown> | null }
    | null
    | undefined,
  fallbackEmail?: string,
): Record<string, unknown> {
  const vars: Record<string, unknown> = {};
  const email = contact?.email ?? fallbackEmail;
  if (email) vars.email = email;
  const name = contact?.name?.trim();
  if (name) {
    vars.name = name;
    const [first, ...rest] = name.split(/\s+/);
    vars.first_name = first;
    if (rest.length > 0) vars.last_name = rest.join(" ");
  }
  if (contact?.phone) vars.phone = contact.phone;
  for (const [k, v] of Object.entries(contact?.metadata ?? {})) {
    if (v != null) vars[k] = v;
  }
  return vars;
}

/** Render subject + html with Handlebars; derive plain text when not provided. */
export function render(input: RenderInput): RenderOutput {
  const variables = input.variables ?? {};
  const subject = compile("subject", input.subject)(variables);
  const html = compile("html", input.html)(variables);
  const text = input.text ? compile("text", input.text)(variables) : htmlToText(html);
  return { subject, html, text };
}

/** Pragmatic HTML → text fallback (good enough for previews and a text/plain part). */
export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    // Keep an image's alt text instead of deleting the whole tag. A block that
    // is ONLY an image — a live countdown, a linked video poster — otherwise
    // contributes literally nothing to the text/plain part, so the plain-text
    // reader gets an email with a hole where the offer was. alt="" (decorative)
    // still drops out, which is what an empty alt means.
    .replace(/<img\b[^>]*?\balt\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_m, dq: string, sq: string) => {
      const alt = (dq ?? sq ?? "").trim();
      return alt ? `\n${alt}\n` : "";
    })
    // A link is its address as well as its words. Without it, "Reset your password"
    // in the text part leads nowhere.
    .replace(/<a\b[^>]*?\bhref\s*=\s*(?:"(https?:[^"]*)"|'(https?:[^']*)')[^>]*>([\s\S]*?)<\/a>/gi, (_m, dq: string, sq: string, label: string) => {
      const [url, words] = [dq ?? sq, label.replace(/<[^>]+>/g, "").trim()];
      return !words || words === url ? url : `${words} (${url})`;
    })
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(?:x([0-9a-f]{1,6})|(\d{1,7}));/gi, (_m, hex: string, dec: string) => {
      const code = hex ? Number.parseInt(hex, 16) : Number(dec);
      return code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&amp;/g, "&")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
