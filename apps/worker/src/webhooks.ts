import type { Job } from "bullmq";
import { and, eq, sql } from "drizzle-orm";
import {
  getWebhookQueue,
  WEBHOOK_DISABLE_THRESHOLD,
  WEBHOOK_MAX_ATTEMPTS,
  webhookBody,
  type WebhookDeliverJob,
  type WebhookEventJob,
} from "@rootmail/core";
import { db, deliverWebhook, messages, webhookEndpoints } from "@rootmail/db";

/** Fan an event out to every active endpoint subscribed to it. */
async function fanOut(job: Job<WebhookEventJob>): Promise<void> {
  const data = job.data;
  const endpoints = await db
    .select()
    .from(webhookEndpoints)
    .where(
      and(
        eq(webhookEndpoints.workspaceId, data.workspaceId),
        eq(webhookEndpoints.status, "active"),
      ),
    );
  const matching = endpoints.filter((e) => e.events.includes("*") || e.events.includes(data.event));
  if (matching.length === 0) return;

  // The labels the sender put on the message travel with every event about it.
  const [message] = typeof data.data.id === "string"
    ? await db.select({ tags: messages.tags, metadata: messages.metadata }).from(messages).where(eq(messages.id, data.data.id)).limit(1)
    : [];
  const body = webhookBody(data.event, { ...data.data, ...message }, data.eventId);
  const queue = getWebhookQueue();
  for (const e of matching) {
    await queue.add(
      "deliver",
      { endpointId: e.id, event: data.event, body } satisfies WebhookDeliverJob,
      {
        attempts: WEBHOOK_MAX_ATTEMPTS,
        backoff: { type: "exponential", delay: 10_000 },
        removeOnComplete: { age: 3_600, count: 1_000 },
        removeOnFail: { age: 86_400 },
      },
    );
  }
}

/** Deliver one signed POST to one endpoint, with retries + auto-disable. */
async function deliver(job: Job<WebhookDeliverJob>): Promise<void> {
  const { endpointId, event, body } = job.data;
  const [endpoint] = await db
    .select()
    .from(webhookEndpoints)
    .where(eq(webhookEndpoints.id, endpointId))
    .limit(1);
  if (!endpoint || endpoint.status !== "active") return; // deleted or disabled — drop

  const attempt = job.attemptsMade + 1;
  const sent = await deliverWebhook(endpoint, event, body, attempt);

  if (sent.error === null) {
    if (endpoint.consecutiveFailures !== 0) {
      await db
        .update(webhookEndpoints)
        .set({ consecutiveFailures: 0, updatedAt: new Date() })
        .where(eq(webhookEndpoints.id, endpoint.id));
    }
    return;
  }
  if (attempt < (job.opts.attempts ?? WEBHOOK_MAX_ATTEMPTS)) throw new Error(sent.error); // let BullMQ retry with backoff

  // Given up on this one: count it, and turn off an endpoint that keeps failing.
  // Counted in the database, because deliveries run side by side and adding one
  // to the number read above would lose all but the last of them.
  const failures = sql`${webhookEndpoints.consecutiveFailures} + 1`;
  const gone = sql`${failures} >= ${WEBHOOK_DISABLE_THRESHOLD}`;
  await db
    .update(webhookEndpoints)
    .set({
      consecutiveFailures: failures,
      status: sql`case when ${gone} then 'disabled' else ${webhookEndpoints.status} end`,
      disabledAt: sql`case when ${gone} then now() else ${webhookEndpoints.disabledAt} end`,
      updatedAt: new Date(),
    })
    .where(eq(webhookEndpoints.id, endpoint.id));
}

export async function processWebhookJob(job: Job): Promise<void> {
  if (job.name === "event") return fanOut(job as Job<WebhookEventJob>);
  if (job.name === "deliver") return deliver(job as Job<WebhookDeliverJob>);
}
