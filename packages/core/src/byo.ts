import { createHash } from "node:crypto";
import { env } from "./env";

/**
 * Bring-your-own-provider policy. Pure decisions only, so the "flag off means
 * nothing changes" promise is testable without a database.
 */

/** The global switch. Only the exact string "true" turns it on. */
export function byoGloballyEnabled(value: string | undefined = env.BYO_PROVIDER_ENABLED): boolean {
  return value === "true";
}

/**
 * Every org may connect its own provider, flagged or not. Only the exact string
 * "true" opens it, and only where credentials can be sealed: without that key
 * nobody could save a connection, so the old path stays.
 */
export function byoOpenToAll(value: string | undefined = env.BYO_OPEN, key: string | undefined = env.PROVIDER_CREDENTIALS_KEY): boolean {
  return value === "true" && Boolean(key);
}

/** BYO is in effect when the global switch is on AND it is open to all or this org is flagged. */
export function byoEffective(
  orgFlag: boolean | null | undefined,
  global = byoGloballyEnabled(),
  open = byoOpenToAll(),
): boolean {
  return global && (open || orgFlag === true);
}

/**
 * A connection saved before BYO has no webhook token and no verified identities.
 * Opening BYO to everyone must not change how it sends, so it keeps the old
 * path until its owner reconnects it (or the org itself is flagged).
 */
export function isPreByoConnection(
  orgFlag: boolean | null | undefined,
  connection: { webhookToken: string | null } | null | undefined,
): boolean {
  return Boolean(connection && !connection.webhookToken && orgFlag !== true);
}

/** An SES connection saved but whose SNS topic has not confirmed its subscription yet. */
export const BYO_AWAITING_FEEDBACK = "awaiting_feedback";

export type ProviderRoute =
  | { kind: "platform" }
  | { kind: "ours" }
  | { kind: "own" }
  | { kind: "fail"; reason: string };

/**
 * Which account a message leaves from.
 *
 *  - rootmail's own org: always ours, explicitly (platform mail never uses a BYO).
 *  - no connection: ours (today's behaviour).
 *  - connection usable: theirs.
 *  - connection NOT usable:
 *      unflagged → ours, silently (today's behaviour, preserved byte for byte);
 *      flagged   → fail loudly. A beta tenant's volume on our sandboxed account
 *                  is exactly what BYO exists to avoid.
 */
export function decideProviderRoute(input: {
  isInternal: boolean;
  flagged: boolean;
  connection: { status: string } | null;
  buildError: string | null;
  /** A kind that exists only behind the flag (SMTP). Never routed — nor replaced by ours — while unflagged. */
  byoOnly?: boolean;
}): ProviderRoute {
  if (input.isInternal) return { kind: "platform" };
  const c = input.connection;
  if (!c) return { kind: "ours" };
  if (input.byoOnly && !input.flagged) {
    return { kind: "fail", reason: "own-provider sending is switched off for your organization, so this connection can't be used" };
  }
  const usable = c.status === "active" && input.buildError === null;
  if (usable) return { kind: "own" };
  if (!input.flagged) return { kind: "ours" };
  if (c.status === BYO_AWAITING_FEEDBACK) {
    return { kind: "fail", reason: "your SNS topic hasn't confirmed its subscription to Rootmail yet, so bounces couldn't reach your suppression list" };
  }
  if (c.status !== "active") {
    return { kind: "fail", reason: `the connection is ${c.status}` };
  }
  return { kind: "fail", reason: input.buildError ?? "the stored credentials could not be read" };
}

/** The exact text a failed BYO message carries, shown on the message and the card. */
export function byoFailureMessage(provider: string, reason: string): string {
  const name = provider === "mailgun" ? "Mailgun" : provider === "ses" ? "Amazon SES" : provider;
  const what = provider === "smtp" ? "SMTP server" : `${name} account`;
  return `Not sent: your ${what} didn't accept this message (${reason}). Nothing was sent through Rootmail's account. Fix it in Settings → Sending → Sending account.`;
}

function domainOf(email: string): string {
  const at = email.lastIndexOf("@");
  return at < 0 ? "" : email.slice(at + 1).trim().toLowerCase();
}

/**
 * Is this From allowed through the tenant's provider?
 * Allowed: the address itself, or its domain, appears in the provider's
 * verified identities. Subdomains are NOT implied — providers verify exact names.
 */
export function fromAllowedForByo(fromEmail: string, verified: string[] | null | undefined): boolean {
  const list = (verified ?? []).map((v) => v.trim().toLowerCase()).filter(Boolean);
  if (list.length === 0) return false;
  const addr = fromEmail.trim().toLowerCase();
  return list.includes(addr) || list.includes(domainOf(addr));
}

export const BYO_BETA_ADDRESS_REFUSED =
  "The beta+ address belongs to Rootmail's account, so it can't send through your own provider. Use an address on a domain your provider has verified.";

export function byoFromNotVerified(fromEmail: string, verified: string[]): string {
  return `${domainOf(fromEmail) || fromEmail} isn't verified at your provider, so it can't send this. Verified there: ${verified.length ? verified.join(", ") : "nothing yet"}.`;
}

// --- Which account a client's domain lives in ---------------------------------

/** "ses:<aws account>:<region>". The same account keeps its key when its credentials change. */
export function sesAccountKey(accountId: string, region: string): string {
  return `ses:${accountId}:${region}`;
}
/** Mailgun gives no account id, so the API key stands in for it, hashed. */
export function mailgunAccountKey(apiKey: string, region: string): string {
  return `mailgun:${region}:${createHash("sha256").update(apiKey).digest("hex").slice(0, 16)}`;
}
export function smtpAccountKey(host: string): string {
  return `smtp:${host.toLowerCase()}`;
}
export function providerOfAccount(key: string): "ses" | "mailgun" | "smtp" {
  return key.startsWith("ses:") ? "ses" : key.startsWith("mailgun:") ? "mailgun" : "smtp";
}

/**
 * May this message leave as this address, through the platform's own account?
 *
 * The account-wide list answers for the platform itself. It holds every client's
 * domain too, so on its own it would let one client's key send as its neighbour,
 * and let a client's mail go out uncounted. A client's domain therefore belongs
 * to that client's messages and to nobody else's.
 */
export function ownFromAllowed(input: {
  fromEmail: string;
  verified: string[] | null | undefined;
  /** The client this message belongs to, when its domain is verified in this account. */
  clientDomain?: string | null;
  /** The From's domain is set up for some other client, or this message names no client. */
  belongsToAnotherClient?: boolean;
}): boolean {
  if (input.clientDomain && domainOf(input.fromEmail) === input.clientDomain.toLowerCase()) return true;
  return !input.belongsToAnotherClient && fromAllowedForByo(input.fromEmail, input.verified);
}

export function byoFromIsAClients(fromEmail: string): string {
  return `${domainOf(fromEmail)} is set up for one of your clients, so only that client's messages can use it. Send it as that client (X-Rootmail-Subtenant), or use an address on a domain of your own.`;
}

/** SNS TopicArn must be exactly the one the tenant registered. */
export function snsTopicMatches(registered: string | null | undefined, received: string | undefined): boolean {
  return Boolean(registered && received && registered.trim() === received.trim());
}

/** Redis channel the API publishes on when an org connects, replaces or disconnects a provider. */
export const PROVIDER_CHANGED_CHANNEL = "rootmail:sending-provider:changed";

/** Domains that are Rootmail's. A tenant can never route these through its own provider. */
export function isRootmailOwnedDomain(domain: string, extra: (string | null | undefined)[] = []): boolean {
  const d = domain.trim().toLowerCase().replace(/^.*@/, "");
  const owned = ["rootmail.io", "rootmail.dev", ...extra.map((x) => x?.trim().toLowerCase()).filter(Boolean)] as string[];
  return owned.some((o) => d === o || d.endsWith(`.${o}`));
}

/** The public URL a tenant points its provider's events at. */
export function byoWebhookUrl(base: string, token: string, provider: "ses" | "mailgun"): string {
  return `${base.replace(/\/+$/, "")}/v1/webhooks/byo/${token}/${provider}`;
}
