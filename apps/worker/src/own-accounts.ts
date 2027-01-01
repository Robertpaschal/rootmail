import { and, eq } from "drizzle-orm";
import { enqueueWebhookEvent, fromAllowedForByo, newId } from "@rootmail/core";
import { allowIdentityForTenant, isTenantPausedError, readTenantPause, type TenantPause } from "@rootmail/core/own-ses";
import { auditEntries, byoStateForOrg, db, orgSendingProviders, type SubTenant, subTenants } from "@rootmail/db";
import { amazonPauseChanges, amazonPauseReason, type Connection, openOwnAccount, syncOwnClients } from "@rootmail/db/own-account";
import { sendTenantAlert } from "./tenant-alerts";

// Platforms that send from their own account. Each of their clients has its own
// SES tenant there, so Amazon counts, limits and stops them one by one.

interface Account {
  connection: Connection;
  accountKey: string | null;
  sendingDomains: string[];
}

/** Which of the account's identities a From address uses: the address itself, else its domain. */
function identityOf(fromEmail: string, verified: string[]): string {
  const address = fromEmail.trim().toLowerCase();
  return verified.some((v) => v.toLowerCase() === address) ? address : address.slice(address.lastIndexOf("@") + 1);
}

/**
 * The tenant this client's message goes out under, or null to send without one:
 * the client isn't in this account, has no tenant yet, or the account has no
 * event set (SES takes a tenant only together with one).
 *
 * A client may send as an address of the platform's, not only its own domain.
 * SES refuses that until the tenant is allowed to use it, so the first such
 * message allows it, once.
 */
export async function clientTenant(account: Account, client: SubTenant, fromEmail: string): Promise<string | null> {
  const { connection } = account;
  if (connection.provider !== "ses" || !connection.configurationSet) return null;
  if (!client.sesTenantName || !account.accountKey || client.identityAccount !== account.accountKey) return null;

  const identity = identityOf(fromEmail, account.sendingDomains);
  const known = client.sesTenantIdentities ?? [];
  if (identity === client.sendingDomain.toLowerCase() || known.includes(identity)) return client.sesTenantName;
  if (!fromAllowedForByo(fromEmail, account.sendingDomains)) return null;

  const own = openOwnAccount(connection);
  if (own?.kind !== "ses") return null;
  try {
    await allowIdentityForTenant(own.ses, { name: client.sesTenantName, region: own.region, accountId: own.accountId, identity });
  } catch (e) {
    // The message is good either way, so it goes out, only uncounted at Amazon.
    console.warn(`[own-account] ${client.id} can't use ${identity} in its tenant yet: ${String(e)}`);
    return null;
  }
  await db.update(subTenants).set({ sesTenantIdentities: [...known, identity], updatedAt: new Date() }).where(eq(subTenants.id, client.id));
  return client.sesTenantName;
}

/**
 * A send failed. If that was Amazon having stopped this client, record it now
 * instead of waiting for the sweep, and return the reason for the message.
 */
export async function notePauseFromSend(account: Account, client: SubTenant, error: unknown): Promise<string | null> {
  if (!client.sesTenantArn || !isTenantPausedError(error)) return null;
  const own = openOwnAccount(account.connection);
  if (own?.kind !== "ses") return null;
  const pause = await readTenantPause(own.ses, client.sesTenantArn).catch(() => null);
  if (!pause) return null;
  const [now] = await db.select().from(subTenants).where(eq(subTenants.id, client.id)).limit(1);
  // Many messages can find this out at once; only the first one tells anybody.
  if (now && now.reputationState !== "paused") await applyAmazonPause(now, pause);
  return amazonPauseReason(pause);
}

async function record(client: SubTenant, to: "paused" | "ok", reason: string, source: string): Promise<void> {
  const at = new Date().toISOString();
  await db.insert(auditEntries).values({
    id: newId("audit"),
    workspaceId: client.workspaceId,
    subTenantId: client.id,
    messageId: null,
    event: to === "paused" ? "tenant_paused" : "tenant_resumed",
    actor: "amazon",
    actorId: null,
    metadata: { from_state: client.reputationState, to_state: to, reason, source },
  });
  void enqueueWebhookEvent({
    workspaceId: client.workspaceId,
    subTenantId: client.id,
    event: to === "paused" ? "tenant.paused" : "tenant.resumed",
    data: {
      sub_tenant_id: client.id,
      sending_domain: client.sendingDomain,
      state: to,
      previous_state: client.reputationState,
      reason,
      source,
      occurred_at: at,
    },
  });
}

/** Show a pause Amazon made, and tell the platform. */
export async function applyAmazonPause(client: SubTenant, pause: TenantPause): Promise<void> {
  const now = new Date();
  const reason = amazonPauseReason(pause);
  const changed = await db
    .update(subTenants)
    .set({
      reputationState: "paused",
      reputationSource: pause.by,
      reputationReason: reason,
      reputationChangedAt: now,
      status: "disabled",
      updatedAt: now,
    })
    // Only from the state we read, so two workers can't both announce it.
    .where(and(eq(subTenants.id, client.id), eq(subTenants.reputationState, client.reputationState)))
    .returning({ id: subTenants.id });
  if (!changed.length) return;
  await record(client, "paused", reason, pause.by);
  await sendTenantAlert({
    workspaceId: client.workspaceId,
    tenantId: client.id,
    tenantName: client.name,
    headline: `Amazon stopped ${client.name}`,
    reason,
    next:
      pause.by === "amazon"
        ? "Your other clients are still sending. Answer the case in your AWS Support Center, and this client starts again by itself once Amazon lifts the stop."
        : "Your other clients are still sending. Fix this client's list, then resume them from their page.",
  });
}

/** Amazon let a client go again. */
async function applyAmazonRelease(client: SubTenant): Promise<void> {
  const now = new Date();
  const changed = await db
    .update(subTenants)
    .set({
      reputationState: "ok",
      reputationSource: null,
      reputationReason: null,
      reputationChangedAt: now,
      reputationResumedAt: now,
      status: client.verifiedAt ? "verified" : "pending_verification",
      updatedAt: now,
    })
    .where(and(eq(subTenants.id, client.id), eq(subTenants.reputationState, "paused")))
    .returning({ id: subTenants.id });
  if (!changed.length) return;
  await record(client, "ok", "Amazon lifted the stop.", client.reputationSource ?? "amazon");
  await sendTenantAlert({
    workspaceId: client.workspaceId,
    tenantId: client.id,
    tenantName: client.name,
    headline: `${client.name} can send again`,
    reason: "Amazon lifted the stop on this client.",
    next: "Their sending is back on. Nothing else is needed.",
  });
}

/** Keep one connected account and what we show about its clients the same. */
export async function syncOwnAccount(connection: Connection): Promise<void> {
  const account = openOwnAccount(connection);
  if (!account) return;
  const { done, waiting } = await syncOwnClients(account, 50);
  if (done || waiting) console.log(`[own-account] ${connection.organizationId}: ${done} client(s) set up, ${waiting} waiting`);
  if (account.kind !== "ses") return;
  for (const { client, pause } of await amazonPauseChanges(account)) {
    await (pause ? applyAmazonPause(client, pause) : applyAmazonRelease(client));
  }
}

export async function processOwnAccountSweep(): Promise<void> {
  const rows = await db.select({ organizationId: orgSendingProviders.organizationId }).from(orgSendingProviders).where(eq(orgSendingProviders.status, "active"));
  for (const { organizationId } of rows) {
    try {
      const { flagged, connection } = await byoStateForOrg(organizationId);
      if (flagged && connection?.status === "active") await syncOwnAccount(connection);
    } catch (err) {
      // One platform's revoked role must not hide another's pause.
      console.warn(`[own-account] sweep failed for ${organizationId}: ${String(err)}`);
    }
  }
}
