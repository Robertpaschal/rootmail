import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { byoEffective, byoGloballyEnabled, env, fromAllowedForByo, isPreByoConnection, type SendsThrough, testRecipientFor } from "@rootmail/core";
import { db } from "./client";
import { isPlatformBetaFrom } from "./conversations";
import { organizations, orgSendingProviders, senderIdentities, type SubTenant, subTenants, verifiedRecipients, workspaces } from "./schema";

/** One policy for the dashboard, API admission and queued campaign/sequence mail. */
export async function sendingAccess(workspaceId: string) {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!workspace) throw new Error("Workspace not found");
  const [own] = await db.select({ provider: orgSendingProviders.provider }).from(orgSendingProviders)
    .where(and(eq(orgSendingProviders.organizationId, workspace.organizationId), eq(orgSendingProviders.status, "active"))).limit(1);
  // Mail through Rootmail's setup only reaches inboxes that confirmed. With an
  // account of their own connected, that is the part sent through us by choice.
  const limited = workspace.environment === "live" && env.MAIL_PROVIDER === "ses" && env.SES_SANDBOX_MODE !== "false";
  return {
    required: limited && !own,
    rootmail_required: limited,
    sandbox: workspace.environment === "test",
    provider: own?.provider ?? env.MAIL_PROVIDER,
    own_provider: Boolean(own),
  };
}

/** Return only addresses that would be refused; never silently trim an audience. */
export async function unverifiedSendRecipients(workspaceId: string, emails: string[], through?: SendsThrough): Promise<string[]> {
  const access = await sendingAccess(workspaceId);
  if (!(through === "rootmail" ? access.rootmail_required : access.required)) return [];
  const verified = await db.select({ email: verifiedRecipients.email }).from(verifiedRecipients)
    .where(and(eq(verifiedRecipients.workspaceId, workspaceId), eq(verifiedRecipients.status, "verified")));
  const ready = new Set(verified.map(r => r.email));
  return [...new Set(emails.map(email => email.trim().toLowerCase()))]
    .filter(email => !testRecipientFor(email) && !ready.has(email));
}

export const RECIPIENT_VERIFICATION_REQUIRED =
  "Rootmail's sending account is still in the SES sandbox. Confirm these test inboxes under Testing & sandbox → Test inboxes before sending. You can also use the delivery scenarios or connect your own approved provider in Settings → Sending.";

/**
 * The org's BYO state, for the paths that only exist behind the flag.
 * With BYO_PROVIDER_ENABLED off this returns { flagged: false } WITHOUT a
 * query, so unflagged callers do no extra work and behave exactly as before.
 */
export async function byoStateForOrg(organizationId: string): Promise<{
  flagged: boolean;
  connection: typeof orgSendingProviders.$inferSelect | null;
}> {
  if (!byoGloballyEnabled()) return { flagged: false, connection: null };
  const [org] = await db.select({ flag: organizations.byoProvider }).from(organizations)
    .where(eq(organizations.id, organizationId)).limit(1);
  if (!byoEffective(org?.flag)) return { flagged: false, connection: null };
  const [connection] = await db.select().from(orgSendingProviders)
    .where(eq(orgSendingProviders.organizationId, organizationId)).limit(1);
  if (isPreByoConnection(org?.flag, connection)) return { flagged: false, connection: null };
  return { flagged: true, connection: connection ?? null };
}

/**
 * Did somebody choose Rootmail's setup for this From? Three ways to have: the
 * address is Rootmail's own, the address was added that way, or it is on the
 * domain of a client that was. Everything else follows the connected account.
 *
 * The choice is always written down first. Nothing falls back to our account
 * because theirs had a bad day.
 */
export async function choseRootmail(organizationId: string, fromEmail: string, subTenantId: string | null): Promise<boolean> {
  if (isPlatformBetaFrom(fromEmail)) return true;
  const email = fromEmail.trim().toLowerCase();
  if (subTenantId) {
    const [client] = await db.select({ domain: subTenants.sendingDomain, through: subTenants.sendsThrough }).from(subTenants)
      .where(eq(subTenants.id, subTenantId)).limit(1);
    if (client && email.endsWith(`@${client.domain.toLowerCase()}`)) return client.through === "rootmail";
  }
  const [sender] = await db.select({ through: senderIdentities.sendsThrough }).from(senderIdentities)
    .where(and(eq(senderIdentities.email, email), eq(senderIdentities.organizationId, organizationId))).limit(1);
  return sender?.through === "rootmail";
}

/** The setup this From's mail leaves through. Counting, checking and sending all ask here. */
export async function sendsThrough(organizationId: string, fromEmail: string, subTenantId: string | null): Promise<SendsThrough> {
  const { connection } = await byoStateForOrg(organizationId);
  if (connection?.status !== "active") return "rootmail";
  return (await choseRootmail(organizationId, fromEmail, subTenantId)) ? "rootmail" : "own";
}

/** True when the org is flagged AND its own provider is active — the condition that lifts the beta daily cap. */
export async function byoActiveForOrg(organizationId: string): Promise<boolean> {
  const s = await byoStateForOrg(organizationId);
  return s.flagged && s.connection?.status === "active";
}

/**
 * Is this From's domain set up for a client other than the one sending? With no
 * client named, any client's domain counts as somebody else's.
 */
export async function isAnotherClientsDomain(organizationId: string, fromEmail: string, subTenantId: string | null): Promise<boolean> {
  const domain = fromEmail.slice(fromEmail.lastIndexOf("@") + 1).trim().toLowerCase();
  const [row] = await db
    .select({ id: subTenants.id })
    .from(subTenants)
    .innerJoin(workspaces, eq(workspaces.id, subTenants.workspaceId))
    .where(and(
      eq(workspaces.organizationId, organizationId),
      eq(workspaces.environment, "live"),
      eq(sql`lower(${subTenants.sendingDomain})`, domain),
      subTenantId ? ne(subTenants.id, subTenantId) : undefined,
    ))
    .limit(1);
  return Boolean(row);
}

/** The client's domain, if this connection is where it is set up and verified. */
export function clientDomainIn(
  connection: Pick<typeof orgSendingProviders.$inferSelect, "accountKey">,
  client: Pick<SubTenant, "sendingDomain" | "identityAccount" | "verifiedAt" | "status"> | null | undefined,
): string | null {
  return client && client.identityAccount !== null && client.identityAccount === connection.accountKey && client.status === "verified"
    ? client.sendingDomain
    : null;
}

/**
 * The address an org sends from when nobody names one: its own verified sender,
 * the one marked default first. Null means it has none, so callers fall back to
 * Rootmail's no-reply.
 *
 * Through the org's own account only what THAT account verified can be used, so a
 * sender confirmed at Rootmail before they connected is passed over, and with no
 * sender chosen the first address or domain of their own stands in. One added to
 * send through Rootmail's setup keeps its place. Never a
 * client's domain.
 */
export async function defaultFromFor(organizationId: string): Promise<{ email: string; displayName: string | null } | null> {
  const senders = await db
    .select({ email: senderIdentities.email, displayName: senderIdentities.displayName, through: senderIdentities.sendsThrough })
    .from(senderIdentities)
    .where(and(eq(senderIdentities.organizationId, organizationId), eq(senderIdentities.status, "verified")))
    .orderBy(desc(senderIdentities.isDefault), asc(senderIdentities.createdAt));
  const { flagged, connection } = await byoStateForOrg(organizationId);
  if (!flagged || connection?.status !== "active") return senders[0] ?? null;

  const verified = connection.sendingDomains ?? [];
  const named = senders.filter((s) => s.through === "rootmail" || isPlatformBetaFrom(s.email) || fromAllowedForByo(s.email, verified));
  const addresses = verified.filter((v) => v.includes("@")).map((email) => ({ email, displayName: null }));
  const domains = verified.filter((v) => !v.includes("@")).map((d) => ({ email: `no-reply@${d}`, displayName: null }));
  for (const from of [...named, ...addresses, ...domains]) {
    if (!(await isAnotherClientsDomain(organizationId, from.email, null))) return from;
  }
  return null;
}

/** The name saved with one of the account's own addresses, if it has one. */
export async function savedSenderName(organizationId: string, email: string): Promise<string | null> {
  const [row] = await db
    .select({ name: senderIdentities.displayName })
    .from(senderIdentities)
    .where(and(eq(senderIdentities.organizationId, organizationId), eq(senderIdentities.email, email.trim().toLowerCase())))
    .limit(1);
  return row?.name?.trim() || null;
}

/**
 * Who mail is from when the sender has no name of its own. Every account's first
 * workspace is called "Production", which is our word and means nothing to the
 * person reading, so that one goes out under the account's name.
 */
export async function workspaceSenderName(workspace: { name: string; slug: string; organizationId: string }): Promise<string> {
  if (workspace.slug !== "production") return workspace.name;
  const [org] = await db.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, workspace.organizationId)).limit(1);
  return org?.name ?? workspace.name;
}
