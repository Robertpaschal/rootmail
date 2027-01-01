import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import { byoEffective, byoGloballyEnabled, env, fromAllowedForByo, isPreByoConnection, testRecipientFor } from "@rootmail/core";
import { db } from "./client";
import { organizations, orgSendingProviders, senderIdentities, type SubTenant, subTenants, verifiedRecipients, workspaces } from "./schema";

/** One policy for the dashboard, API admission and queued campaign/sequence mail. */
export async function sendingAccess(workspaceId: string) {
  const [workspace] = await db.select().from(workspaces).where(eq(workspaces.id, workspaceId)).limit(1);
  if (!workspace) throw new Error("Workspace not found");
  const [own] = await db.select({ provider: orgSendingProviders.provider }).from(orgSendingProviders)
    .where(and(eq(orgSendingProviders.organizationId, workspace.organizationId), eq(orgSendingProviders.status, "active"))).limit(1);
  return {
    required: workspace.environment === "live" && !own && env.MAIL_PROVIDER === "ses" && env.SES_SANDBOX_MODE !== "false",
    sandbox: workspace.environment === "test",
    provider: own?.provider ?? env.MAIL_PROVIDER,
    own_provider: Boolean(own),
  };
}

/** Return only addresses that would be refused; never silently trim an audience. */
export async function unverifiedSendRecipients(workspaceId: string, emails: string[]): Promise<string[]> {
  if (!(await sendingAccess(workspaceId)).required) return [];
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
 * sender chosen the first address or domain of their own stands in. Never a
 * client's domain.
 */
export async function defaultFromFor(organizationId: string): Promise<{ email: string; displayName: string | null } | null> {
  const senders = await db
    .select({ email: senderIdentities.email, displayName: senderIdentities.displayName })
    .from(senderIdentities)
    .where(and(eq(senderIdentities.organizationId, organizationId), eq(senderIdentities.status, "verified")))
    .orderBy(desc(senderIdentities.isDefault), asc(senderIdentities.createdAt));
  const { flagged, connection } = await byoStateForOrg(organizationId);
  if (!flagged || connection?.status !== "active") return senders[0] ?? null;

  const verified = connection.sendingDomains ?? [];
  const named = senders.filter((s) => fromAllowedForByo(s.email, verified));
  const addresses = verified.filter((v) => v.includes("@")).map((email) => ({ email, displayName: null }));
  const domains = verified.filter((v) => !v.includes("@")).map((d) => ({ email: `no-reply@${d}`, displayName: null }));
  for (const from of [...named, ...addresses, ...domains]) {
    if (!(await isAnotherClientsDomain(organizationId, from.email, null))) return from;
  }
  return null;
}
