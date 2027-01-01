import { eq } from "drizzle-orm";
import { getRedis, subscribeConfirmEmail, subscribeConfirmUrl } from "@rootmail/core";
import { confirmationBlocked, db, lists, markConfirmation, organizations, signupSender, waitingSignups, workspaces } from "@rootmail/db";
import { automationSend } from "./send";

const EVERY_SEC = 600;

/**
 * Send the confirmations that couldn't go when somebody signed up. Looked at every
 * ten minutes, because what clears them (midnight, a provider being connected, an
 * inbox being confirmed) happens without telling us.
 */
export async function sendWaitingConfirmations({ force = false } = {}): Promise<number> {
  if (!force && !(await getRedis().set("signup-confirmations:looked", "1", "EX", EVERY_SEC, "NX"))) return 0;
  let sent = 0;
  for (const w of await waitingSignups()) {
    // Signed up this minute: the page they're on is still sending it.
    if (w.since.getTime() > Date.now() - 60_000) continue;
    try {
      const [row] = await db
        .select({ list: lists, workspace: workspaces, org: organizations })
        .from(lists)
        .innerJoin(workspaces, eq(workspaces.id, lists.workspaceId))
        .innerJoin(organizations, eq(organizations.id, workspaces.organizationId))
        .where(eq(lists.id, w.listId))
        .limit(1);
      if (!row?.list.signupEnabled) continue;
      const from = await signupSender(row.org, w.subTenantId);
      const blocked = await confirmationBlocked(row.org, row.workspace, w.subTenantId, from.email, w.email);
      if (blocked) {
        if (blocked !== w.reason) await markConfirmation(w.listId, w.email, blocked);
        continue;
      }
      // Written first: if it then fails the person can sign up again, but nobody is sent two.
      await markConfirmation(w.listId, w.email, "sent");
      await automationSend({
        workspaceId: w.workspaceId,
        subTenantId: w.subTenantId,
        organizationId: row.org.id,
        mode: row.workspace.environment === "test" ? "test" : "live",
        type: "transactional",
        to: w.email,
        fromEmail: from.email,
        fromName: from.name,
        ...subscribeConfirmEmail({
          orgName: from.name,
          audienceName: row.list.name,
          confirmUrl: subscribeConfirmUrl({ w: w.workspaceId, l: w.listId, e: w.email, ...(w.name ? { n: w.name } : {}) }),
        }),
      });
      sent += 1;
    } catch (err) {
      console.error(`[signups] confirmation to ${w.email} failed:`, err instanceof Error ? err.message : err);
    }
  }
  return sent;
}
