import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { clearThrottle, enqueueWebhookEvent, Errors, newId } from "@rootmail/core";
import { auditEntries, db, type Workspace, workspaces } from "@rootmail/db";

const RESUME_WINDOW_DAYS = 30;
/** How often an account may start itself again in that window. Staff have no limit. */
export const MAX_SELF_RESUMES = 2;

/**
 * Start a workspace's own sending again after a pause.
 *
 * The same rule a client has: twice in a month is "they fixed it and it went
 * wrong again"; a third time is a pattern that needs a person who doesn't work
 * for the sender. The sweep then judges only mail sent from this moment, or the
 * week that caused the pause would cause it again within minutes.
 */
export async function resumeWorkspace(
  ws: Workspace,
  by: { actor: "user" | "api_key" | "staff"; actorId: string | null },
): Promise<Workspace> {
  if (ws.reputationState !== "paused") throw Errors.badRequest(`Sending from "${ws.name}" isn't paused.`);

  if (by.actor !== "staff") {
    const since = new Date(Date.now() - RESUME_WINDOW_DAYS * 86_400_000);
    const [{ n } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(auditEntries)
      .where(
        and(
          eq(auditEntries.workspaceId, ws.id),
          isNull(auditEntries.subTenantId),
          eq(auditEntries.event, "tenant_resumed"),
          sql`${auditEntries.metadata}->>'from_state' = 'paused'`,
          sql`${auditEntries.metadata}->>'source' = 'self'`,
          gte(auditEntries.occurredAt, since),
        ),
      );
    if (n >= MAX_SELF_RESUMES) {
      throw Errors.badRequest(
        `You've started sending again ${n} times in the last ${RESUME_WINDOW_DAYS} days and it has been paused again each time. Contact support and we'll go through the list with you.`,
      );
    }
  }

  const now = new Date();
  const [updated] = await db
    .update(workspaces)
    .set({
      reputationState: "ok",
      reputationReason: null,
      reputationChangedAt: now,
      reputationResumedAt: now,
      updatedAt: now,
    })
    .where(and(eq(workspaces.id, ws.id), eq(workspaces.reputationState, "paused")))
    .returning();
  if (!updated) throw Errors.badRequest(`Sending from "${ws.name}" isn't paused.`);
  await clearThrottle(ws.id).catch(() => {});

  await db.insert(auditEntries).values({
    id: newId("audit"),
    workspaceId: ws.id,
    subTenantId: null,
    messageId: null,
    event: "tenant_resumed",
    actor: by.actor === "staff" ? "system" : by.actor,
    actorId: by.actorId,
    metadata: {
      scope: "workspace",
      from_state: "paused",
      to_state: "ok",
      source: by.actor === "staff" ? "staff" : "self",
      reason: by.actor === "staff" ? "Started again by rootmail support." : "Started again by the account.",
      previous_reason: ws.reputationReason,
      previous_metrics: ws.reputationMetrics,
    },
  });
  void enqueueWebhookEvent({
    workspaceId: ws.id,
    subTenantId: null,
    event: "tenant.resumed",
    data: {
      scope: "workspace",
      workspace_id: ws.id,
      state: "ok",
      previous_state: "paused",
      occurred_at: now.toISOString(),
    },
  });
  return updated;
}
