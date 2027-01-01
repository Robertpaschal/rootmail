/**
 * Reading the lists people bring from somewhere else: the contact importer on
 * Audience and the do-not-send importer on Deliverability.
 *
 * Nothing here decides quietly. A file becomes a table, every column gets a
 * guess at what it is, and the screen shows the guess before anything is sent.
 */

export interface Table {
  headers: string[];
  rows: string[][];
}

/** One delimited text file, quotes and line breaks inside quotes included (RFC 4180). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const delimiter = pickDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    row.push(cell.trim());
    cell = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (src[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (ch === delimiter) endCell();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      endRow();
    } else cell += ch;
  }
  endRow();
  return rows;
}

/** Comma, semicolon (spreadsheets in much of Europe) or tab: whichever the first line uses. */
function pickDelimiter(src: string): string {
  const line = src.slice(0, src.search(/[\r\n]|$/)).replace(/"[^"]*"/g, "");
  return [",", ";", "\t"].reduce((best, d) => (line.split(d).length > line.split(best).length ? d : best), ",");
}

/** A file as a table. Takes CSV, and the JSON that Amazon's and Postmark's tools print. */
export function readTable(text: string): Table {
  const fromJson = readJson(text);
  if (fromJson) return fromJson;
  const all = parseCsv(text);
  if (all.length === 0) return { headers: [], rows: [] };
  const width = Math.max(...all.map((r) => r.length));
  // A first row with an address in it is a person, not a row of names.
  const named = !all[0].some(isEmail);
  const headers = Array.from({ length: width }, (_, i) => (named && all[0][i]) || `Column ${i + 1}`);
  return { headers, rows: named ? all.slice(1) : all };
}

function readJson(text: string): Table | null {
  if (!/^\s*[[{]/.test(text)) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    const list = Array.isArray(parsed) ? parsed : Object.values(parsed as object).find(Array.isArray);
    const items = (list ?? []).filter((x: unknown): x is Record<string, unknown> => !!x && typeof x === "object");
    if (items.length === 0) return null;
    const headers = [...new Set(items.flatMap((x) => Object.keys(x)))];
    return {
      headers,
      rows: items.map((x) => headers.map((h) => (x[h] == null ? "" : typeof x[h] === "object" ? JSON.stringify(x[h]) : String(x[h])))),
    };
  } catch {
    return null;
  }
}

const isEmail = (v: string | undefined) => !!v && /^[^\s@,;"]+@[^\s@,;"]+\.[^\s@,;"]+$/.test(v);

// ── What each column is ──────────────────────────────────────────────────────

/** "keep" stores the column on the person under its own name; "skip" leaves it out. */
export type Column = "email" | "name" | "first_name" | "last_name" | "tags" | "status" | "left" | "keep" | "skip";

const key = (h: string) =>
  h
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** The name a kept column goes by on the person, and in a template. */
export const fieldName = key;

/** The column with the addresses: named like one and full of them, else just full of them. */
function emailColumn({ headers, rows }: Table): number {
  const sample = rows.slice(0, 50);
  const full = headers.map((_, i) => sample.filter((r) => isEmail(r[i])).length);
  const named = headers.findIndex((h, i) => /mail|^address$|recipient|^to$/.test(key(h)) && full[i] > 0);
  if (named >= 0) return named;
  const most = Math.max(0, ...full);
  return most > 0 ? full.indexOf(most) : -1;
}

/** Columns every export carries and nobody writes an email with. */
const NOISE = /^(id|.*_id|euid|leid|ip|.*_ip|created.*|updated.*|confirm_time|optin_time|last_changed|latitude|longitude|gmtoff|dstoff|timezone|cc|region|member_rating|list_member)$/;

export function guessColumns(table: Table): Column[] {
  const email = emailColumn(table);
  const used = new Set<Column>();
  const once = (c: Column): Column => (used.has(c) ? "keep" : (used.add(c), c));
  return table.headers.map((h, i) => {
    if (i === email) return "email";
    const k = key(h);
    const empty = table.rows.every((r) => !r[i]);
    if (empty) return "skip";
    if (/^(first_?name|fname|given_name)$/.test(k)) return once("first_name");
    if (/^(last_?name|lname|surname|family_name)$/.test(k)) return once("last_name");
    if (/^(name|full_?name|contact_name|display_name|recipient_name)$/.test(k)) return once("name");
    if (/^(tags?|labels?|groups?)$/.test(k)) return once("tags");
    // A date or a yes here means they left: Mailchimp's UNSUB_TIME, Resend's unsubscribed.
    if (/^(unsub.*|is_unsub.*|clean_time|cleaned.*|opted?_out.*|bounced.*|complained.*)$/.test(k)) return "left";
    if (/^(subscribed|is_subscribed|status|.*_status|state|consent|subscription)$/.test(k)) return once("status");
    return NOISE.test(k) ? "skip" : "keep";
  });
}

// ── People ───────────────────────────────────────────────────────────────────

export interface ContactEntry {
  email: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  tags?: string[];
  metadata?: Record<string, unknown>;
  status?: string;
}

const NO = /^(|false|no|n|0|null|none|never)$/i;

function readTags(raw: string): string[] {
  if (raw.startsWith("[")) {
    try {
      const list: unknown = JSON.parse(raw);
      if (Array.isArray(list)) return list.map(String).map((t) => t.trim()).filter(Boolean);
    } catch {
      /* read it as text below */
    }
  }
  return raw.split(/[,;|]/).map((t) => t.replace(/^["'\s]+|["'\s]+$/g, "")).filter(Boolean);
}

/** The rows as people. `without` counts the ones that had no address to write to. */
export function toContacts(table: Table, columns: Column[]): { entries: ContactEntry[]; without: number } {
  const entries: ContactEntry[] = [];
  let without = 0;
  for (const r of table.rows) {
    const p: ContactEntry = { email: "" };
    const metadata: Record<string, unknown> = {};
    columns.forEach((c, i) => {
      const v = r[i]?.trim() ?? "";
      if (!v) return;
      if (c === "email") p.email = v;
      else if (c === "name" || c === "first_name" || c === "last_name") p[c] = v;
      else if (c === "tags") p.tags = readTags(v);
      else if (c === "status") p.status ??= v;
      else if (c === "left" && !NO.test(v)) p.status = /clean|bounce/.test(key(table.headers[i])) ? "bounced" : /complain/.test(key(table.headers[i])) ? "complained" : "unsubscribed";
      else if (c === "keep") {
        // Mailgun keeps every custom field in one JSON column.
        const fields = v.startsWith("{") ? readObject(v) : null;
        if (fields) Object.assign(metadata, fields);
        else metadata[key(table.headers[i])] = v;
      }
    });
    if (!isEmail(p.email)) {
      without++;
      continue;
    }
    if (Object.keys(metadata).length > 0) p.metadata = metadata;
    entries.push(p);
  }
  return { entries, without };
}

function readObject(v: string): Record<string, unknown> | null {
  try {
    const o: unknown = JSON.parse(v);
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Did this person leave, going by the words their last provider used? Mirrors the API's own reading. */
export const hasLeft = (status: string | undefined) =>
  !!status && /unsub|bounce|clean|complain|spam|abuse|suppress|removed|opted.?out|^(false|no|0)$/i.test(status.trim());

// ── Addresses not to send to ─────────────────────────────────────────────────

export type Reason = "bounce" | "complaint" | "unsubscribe" | "manual";

export const REASON_LABEL: Record<Reason, string> = {
  bounce: "Bounced",
  complaint: "Marked as spam",
  unsubscribe: "Unsubscribed",
  manual: "Blocked by hand",
};

/** One provider's word for why, in ours. Null when it isn't a reason at all. */
export function readReason(raw: string): Reason | null {
  const r = raw.toLowerCase();
  // SendGrid and Mailgun print what the mail server said: "550 5.1.1 User unknown".
  if (/^[45]\d\d\b|^[45]\.\d+\.\d+/.test(r.trim())) return "bounce";
  if (/complain|spam|abuse/.test(r)) return "complaint";
  if (/unsub|opt.?out/.test(r)) return "unsubscribe";
  if (/bounce|invalid|block|undeliver|unknown|does not exist|mailbox/.test(r)) return "bounce";
  if (/manual|suppress|admin|customer/.test(r)) return "manual";
  return null;
}

/** What a file without a reason column holds, by its name: "bounces.csv", "spam_reports.csv". */
export const reasonFromFileName = (name: string | null): Reason | null => (name ? readReason(name.replace(/[_-]/g, " ")) : null);

export function toSuppressions(table: Table): { entries: { email: string; reason: Reason | null }[]; without: number } {
  const email = emailColumn(table);
  // Any column may say why, so each row takes the first cell that reads as a reason,
  // starting with the columns that are named like one.
  const order = table.headers
    .map((h, i) => ({ i, named: /reason|type|status|event|origin|cause|code|error/.test(key(h)) }))
    .filter((c) => c.i !== email && c.named)
    .map((c) => c.i);
  const entries: { email: string; reason: Reason | null }[] = [];
  let without = 0;
  for (const r of table.rows) {
    if (email < 0 || !isEmail(r[email])) {
      without++;
      continue;
    }
    let reason: Reason | null = null;
    for (const i of order) reason ??= readReason(r[i] ?? "");
    entries.push({ email: r[email], reason });
  }
  return { entries, without };
}
