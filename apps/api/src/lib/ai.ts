import Anthropic from "@anthropic-ai/sdk";
import { Errors, env } from "@rootmail/core";

// AI returns editor *doc blocks* (not raw HTML), so the output always flows
// through the dashboard's allowlist serializer (safeUrl/safeColor) — untrusted
// model output can never inject script/markup. We additionally normalize to a
// known node subset here so a malformed response can't break the editor.

export interface AiDocNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: AiDocNode[];
  text?: string;
  marks?: { type: string; attrs?: Record<string, unknown> }[];
}

export interface AiDraft {
  subject: string;
  blocks: AiDocNode;
  source: "claude";
}

const BLOCK_TYPES = new Set([
  "heading",
  "paragraph",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "button",
  "horizontalRule",
  "footer",
]);
const MARK_TYPES = new Set(["bold", "italic", "link", "code", "strike", "underline"]);

function normalizeNode(input: unknown): AiDocNode | null {
  if (!input || typeof input !== "object") return null;
  const n = input as Record<string, unknown>;
  const type = typeof n.type === "string" ? n.type : null;
  if (!type) return null;

  if (type === "text") {
    const text = typeof n.text === "string" ? n.text : "";
    if (!text) return null;
    const marks = Array.isArray(n.marks)
      ? (n.marks as unknown[])
          .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
          .filter((m) => MARK_TYPES.has(String(m.type)))
          .map((m) => ({ type: String(m.type), attrs: m.attrs as Record<string, unknown> | undefined }))
      : [];
    return marks.length ? { type: "text", text, marks } : { type: "text", text };
  }

  if (!BLOCK_TYPES.has(type)) return null;
  const node: AiDocNode = { type };
  if (n.attrs && typeof n.attrs === "object") node.attrs = n.attrs as Record<string, unknown>;
  if (Array.isArray(n.content)) {
    const content = (n.content as unknown[])
      .map(normalizeNode)
      .filter((x): x is AiDocNode => x !== null);
    if (content.length) node.content = content;
  }
  return node;
}

function normalizeDoc(raw: unknown): AiDocNode {
  const r = (raw ?? {}) as Record<string, unknown>;
  const content = Array.isArray(r.content)
    ? (r.content as unknown[]).map(normalizeNode).filter((x): x is AiDocNode => x !== null)
    : [];
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}

const SYSTEM_PROMPT = `You are an email copywriter for a transactional/marketing email tool.
Given a request, write a concise, friendly marketing email as a JSON document.
Respond with ONLY a JSON object (no prose, no code fences) of the exact shape:
{"subject": string, "blocks": {"type":"doc","content":[ ...nodes ]}}
Allowed node types: heading (attrs.level 1-3), paragraph, bulletList/orderedList with listItem children,
blockquote, button (attrs.label, attrs.href: the link the request gives, else "{{action_url}}"), horizontalRule, footer
(attrs.text, attrs.showUnsubscribe:true). Text nodes: {"type":"text","text":...} with optional marks
bold/italic/link (link attrs.href). Greet with {{name}} if at all. Write the product's real name when the request
gives it and say "us" when it doesn't; use no other {{placeholders}}. No em-dashes, no emoji. Keep it short.`;

function parseModelJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  return JSON.parse((fenced ? fenced[1] : text).trim());
}

let client: Anthropic | null | undefined;
function getClient(): Anthropic | null {
  if (client === undefined) {
    client = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null;
  }
  return client;
}

/** Says no before anything is counted or streamed, in words a screen can show. */
export function assertAssistantAvailable(): void {
  if (!env.ANTHROPIC_API_KEY) throw Errors.assistantUnavailable();
}

/** Draft an email from a sentence. When it can't, it says so: whatever this returns ends up in somebody's email. */
export async function generateTemplateDraft(prompt: string): Promise<AiDraft> {
  const anthropic = getClient();
  if (!anthropic) throw Errors.assistantUnavailable();
  try {
    const msg = await anthropic.messages.create({
      model: env.AI_MODEL,
      max_tokens: 1500,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: prompt }],
    });
    const text = msg.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const parsed = parseModelJson(text) as { subject?: unknown; blocks?: unknown };
    const subject = typeof parsed.subject === "string" && parsed.subject ? parsed.subject : "An update";
    return { subject, blocks: normalizeDoc(parsed.blocks), source: "claude" };
  } catch (err) {
    console.warn(`[ai] draft failed: ${String(err)}`);
    throw Errors.assistantUnavailable();
  }
}
