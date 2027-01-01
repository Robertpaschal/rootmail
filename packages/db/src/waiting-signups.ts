import { and, desc, eq, gte, sql } from "drizzle-orm";
import { env } from "@rootmail/core";
import { db } from "./client";
import { entitlementsFor } from "./entitlements";
import { blockedBy, usageForOrg } from "./metering";
import { contactEvents, contacts, listContacts, type Organization, subTenants, suppressions, type Workspace } from "./schema";
import { defaultFromFor, sendsThrough, unverifiedSendRecipients } from "./sending-access";
import { isSuppressed, sameAddress } from "./suppression";

// Somebody who asked to join an audience that confirms first, whose confirmation
// email couldn't go out. They asked, so they're kept; they haven't confirmed, so
// they aren't in the audience. The email goes as soon as it can.

/** Why it couldn't go, in words for the person whose audience it is. */
export const WAITING_BECAUSE = {
  inbox_not_confirmed: "During the beta, Rootmail's setup only reaches inboxes you've confirmed. Connect your own provider, or confirm the inbox, and the email goes out.",
  daily_limit: "Today's emails were used up. It goes out when the count starts again at midnight UTC.",
  monthly_limit: "This month's emails were used up. It goes out when there's room.",
  do_not_send: "This address is on your do-not-send list because it bounced or reported spam.",
  sending_stopped: "Sending is stopped for this account.",
  not_sent: "It couldn't be sent. We keep trying.",
} as const;
export type WaitingReason = keyof typeof WAITING_BECAUSE;

/** After this we stop trying: an email that explains itself weeks late is a surprise. */
const KEEP_DAYS = 30;

export interface WaitingSignup {
  workspaceId: string;
  subTenantId: string | null;
  listId: string;
  email: string;
  name: string | null;
  reason: WaitingReason;
  since: Date;
}

/** Everyone still waiting, newest first, once each. */
export async function waitingSignups(listId?: string): Promise<WaitingSignup[]> {
  const rows = await db
    .select()
    .from(contactEvents)
    .where(
      and(
        listId ? eq(contactEvents.listId, listId) : undefined,
        eq(contactEvents.kind, "subscribed"),
        gte(contactEvents.occurredAt, new Date(Date.now() - KEEP_DAYS * 86_400_000)),
        sql`${contactEvents.metadata} ->> 'confirmation' = 'waiting'`,
        sql`not exists (select 1 from ${listContacts} join ${contacts} on ${contacts.id} = ${listContacts.contactId}
          where ${listContacts.listId} = ${contactEvents.listId} and ${contacts.email} = ${contactEvents.email} and ${contacts.status} = 'active')`,
      ),
    )
    .orderBy(desc(contactEvents.occurredAt))
    .limit(1_000);
  const seen = new Set<string>();
  return rows.flatMap((r) => {
    const key = `${r.listId}:${r.email}`;
    if (!r.listId || seen.has(key)) return [];
    seen.add(key);
    const { reason, name } = r.metadata as { reason?: WaitingReason; name?: string };
    return [{ workspaceId: r.workspaceId, subTenantId: r.subTenantId, listId: r.listId, email: r.email, name: name ?? null, reason: reason && reason in WAITING_BECAUSE ? reason : "not_sent", since: r.occurredAt }];
  });
}

/** Write down what happened to somebody's confirmation: it went, or why it still hasn't. */
export async function markConfirmation(listId: string, email: string, result: "sent" | WaitingReason): Promise<void> {
  const change = result === "sent" ? { confirmation: "sent" } : { confirmation: "waiting", reason: result };
  await db
    .update(contactEvents)
    .set({ metadata: sql`(${contactEvents.metadata} - 'reason') || ${JSON.stringify(change)}::jsonb` })
    .where(and(eq(contactEvents.listId, listId), eq(contactEvents.email, email), eq(contactEvents.kind, "subscribed"), sql`${contactEvents.metadata} ->> 'confirmation' = 'waiting'`));
}

/** Who the confirmation is from: the client whose audience it is, else the account. */
export async function signupSender(org: Organization, subTenantId: string | null): Promise<{ email: string; name: string }> {
  if (subTenantId) {
    const [client] = await db.select({ name: subTenants.name, domain: subTenants.sendingDomain }).from(subTenants).where(eq(subTenants.id, subTenantId)).limit(1);
    if (client) return { email: `no-reply@${client.domain}`, name: client.name };
  }
  const own = await defaultFromFor(org.id);
  return { email: own?.email ?? `no-reply@${env.ROOTMAIL_DOMAIN}`, name: own?.displayName ?? org.name };
}

/** What stands in the way of this confirmation right now, or null when it can go. */
export async function confirmationBlocked(org: Organization, workspace: Workspace, subTenantId: string | null, from: string, email: string): Promise<WaitingReason | null> {
  if (org.sendingSuspended || (!subTenantId && workspace.reputationState === "paused")) return "sending_stopped";
  const rows = await db.select({ subTenantId: suppressions.subTenantId, reason: suppressions.reason }).from(suppressions)
    .where(and(eq(suppressions.workspaceId, workspace.id), sameAddress(suppressions.email, email)));
  if (isSuppressed(rows, { type: "transactional", subTenantId })) return "do_not_send";
  const through = await sendsThrough(org.id, from, subTenantId);
  if ((await unverifiedSendRecipients(workspace.id, [email], through)).length) return "inbox_not_confirmed";
  const full = blockedBy(await entitlementsFor(org), await usageForOrg(org.id), "emails", 1, through);
  return full ? (full === "month" ? "monthly_limit" : "daily_limit") : null;
}
