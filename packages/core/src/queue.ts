import { Queue, type ConnectionOptions } from "bullmq";
import type { Priority, SystemMailClass } from "./constants";
import { newId } from "./ids";
import { getRedis } from "./redis";

// BullMQ bundles its own ioredis types; this monorepo may resolve a different
// patch of ioredis. The instances are runtime-compatible, so we present our
// connection as BullMQ's ConnectionOptions at the boundary.
export function bullConnection(): ConnectionOptions {
  return getRedis() as unknown as ConnectionOptions;
}

// Redis Cluster (e.g. ElastiCache Serverless) shards keys by slot, but BullMQ's
// Lua scripts touch several keys per queue at once — they must hash to ONE slot.
// A `{…}` hash-tag prefix forces that. MUST be identical on every Queue AND Worker
// (producers + consumers) or they won't see each other's jobs.
export const BULL_PREFIX = "{rootmail}";

// Note: BullMQ disallows ":" in queue names (it's the internal Redis key separator).
export const SEND_QUEUE = "rootmail-send";

export interface SendJobData {
  messageId: string;
  workspaceId: string;
  /**
   * How many times the per-tenant throttle has pushed this message to a later
   * window. Capped at REPUTATION_MAX_DEFERRALS so a permanently-throttled tenant
   * can't accumulate an immortal queue.
   */
  throttleDeferrals?: number;
}

// BullMQ: lower number = higher priority.
export const QUEUE_PRIORITY: Record<Priority, number> = {
  high: 1,
  normal: 5,
  low: 10,
};

let sendQueue: Queue<SendJobData> | undefined;

export function getSendQueue(): Queue<SendJobData> {
  if (sendQueue) return sendQueue;
  sendQueue = new Queue<SendJobData>(SEND_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return sendQueue;
}

export interface EnqueueOptions {
  /** Authentication content is consumed once; never automatically retry an ambiguous send. */
  singleAttempt?: boolean;
  priority?: Priority;
  /** Delay before the job becomes available (used for scheduled `send_at`). */
  delayMs?: number;
  /**
   * Which manual re-send this is (1-based). Only set by an explicit retry — it
   * makes the job id distinct so the idempotency guard above does not swallow it.
   */
  attempt?: number;
}

export async function enqueueSend(data: SendJobData, opts: EnqueueOptions = {}) {
  const queue = getSendQueue();
  return queue.add("send", data, {
    priority: QUEUE_PRIORITY[opts.priority ?? "normal"],
    delay: opts.delayMs && opts.delayMs > 0 ? opts.delayMs : undefined,
    attempts: opts.singleAttempt ? 1 : 4,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { age: 86_400, count: 5_000 },
    removeOnFail: { age: 7 * 86_400 },
    // One job per message — protects against duplicate enqueues (queue-level
    // idempotency). A deliberate re-send passes `attempt`, which makes a DISTINCT
    // job id: without it the retry is silently swallowed by this very guard,
    // because the failed job is retained for 7 days under the same id.
    // Hyphen, NOT a colon: BullMQ rejects a job id containing ":" outright
    // ("Custom Id cannot contain :"), the same restriction as queue names. With a
    // colon the retry throws, and the message is left queued with no job behind
    // it — silently never sent, which is worse than refusing to retry at all.
    jobId: opts.attempt ? `${data.messageId}-r${opts.attempt}` : data.messageId,
  });
}

/**
 * Re-queue a send the per-tenant throttle deferred to a later window.
 *
 * Deliberately WITHOUT the `jobId: messageId` that `enqueueSend` sets. That id is
 * queue-level protection against a duplicate enqueue from the API, and BullMQ
 * refuses to re-add an id whose completed job is still retained (24h) — so reusing
 * it here would silently drop every throttled message. Sending twice is prevented
 * regardless by `processSend`, which returns unless the message row is still
 * queued/sending: the row is the real lock, the job id is only a shortcut.
 */
export async function enqueueSendDeferred(data: SendJobData, delayMs: number, opts: Pick<EnqueueOptions, "singleAttempt" | "priority"> = {}): Promise<void> {
  await getSendQueue().add("send", data, {
    delay: Math.max(0, delayMs),
    ...(opts.priority ? { priority: QUEUE_PRIORITY[opts.priority] } : {}),
    attempts: opts.singleAttempt ? 1 : 4,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { age: 86_400, count: 5_000 },
    removeOnFail: { age: 7 * 86_400 },
  });
}

// ---------------------------------------------------------------------------
// Outbound dev webhooks. Producers (API/worker) enqueue a lightweight "event"
// job; the webhook worker fans out to matching endpoints and delivers each with
// its own retries/backoff.
// ---------------------------------------------------------------------------
export const WEBHOOK_QUEUE = "rootmail-webhooks";

export interface WebhookEventJob {
  workspaceId: string;
  subTenantId: string | null;
  event: string;
  /** Set when queued, so a fan-out that runs twice sends the same event twice, not two events. */
  eventId?: string;
  /** Minimal payload — ids/status only (no content/PII beyond the recipient). */
  data: Record<string, unknown>;
}

/** Per-endpoint delivery job (the fan-out target). */
export interface WebhookDeliverJob {
  endpointId: string;
  event: string;
  /** The exact signed request body. */
  body: string;
}

export type WebhookJob = WebhookEventJob | WebhookDeliverJob;

let webhookQueue: Queue<WebhookJob> | undefined;

export function getWebhookQueue(): Queue<WebhookJob> {
  if (webhookQueue) return webhookQueue;
  webhookQueue = new Queue<WebhookJob>(WEBHOOK_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return webhookQueue;
}

/** Fire-and-forget: enqueue a webhook event for fan-out. Never throws into the
 * caller's path (a webhook hiccup must not fail a send or an audit write). */
export async function enqueueWebhookEvent(data: WebhookEventJob): Promise<void> {
  try {
    await getWebhookQueue().add("event", { eventId: newId("event"), ...data }, {
      attempts: 2,
      removeOnComplete: { age: 3_600, count: 1_000 },
      removeOnFail: { age: 86_400 },
    });
  } catch (err) {
    console.warn(`[webhooks] failed to enqueue ${data.event}: ${String(err)}`);
  }
}

// ---------------------------------------------------------------------------
// Sequences — a repeatable "tick" advances all due enrollments. Campaigns —
// one job fans a campaign out to its list.
// ---------------------------------------------------------------------------
export const SEQUENCE_QUEUE = "rootmail-sequences";
export const CAMPAIGN_QUEUE = "rootmail-campaigns";

let sequenceQueue: Queue | undefined;
export function getSequenceQueue(): Queue {
  if (!sequenceQueue) sequenceQueue = new Queue(SEQUENCE_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return sequenceQueue;
}

/** Register the repeatable sequence tick (idempotent — fixed repeat jobId). */
export async function scheduleSequenceTick(everyMs = 60_000): Promise<void> {
  await getSequenceQueue().add(
    "tick",
    {},
    { repeat: { every: everyMs }, jobId: "sequence-tick", removeOnComplete: true, removeOnFail: { count: 50 } },
  );
}

export interface CampaignJob {
  campaignId: string;
  workspaceId: string;
}

let campaignQueue: Queue<CampaignJob> | undefined;
export function getCampaignQueue(): Queue<CampaignJob> {
  if (!campaignQueue) campaignQueue = new Queue<CampaignJob>(CAMPAIGN_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return campaignQueue;
}

/** Take a campaign that hasn't started off the queue. */
export async function unqueueCampaignSend(campaignId: string): Promise<void> {
  await getCampaignQueue().remove(campaignId);
}

/**
 * Queue a campaign, moving it if it was already queued. The id below allows one
 * fan-out per campaign, and adding a second job under it does nothing at all, so
 * without taking the old one off first a new time would be saved and ignored.
 */
export async function enqueueCampaignSend(data: CampaignJob, opts: { delayMs?: number } = {}): Promise<void> {
  await unqueueCampaignSend(data.campaignId);
  await getCampaignQueue().add("send", data, {
    delay: opts.delayMs && opts.delayMs > 0 ? opts.delayMs : undefined,
    attempts: 3,
    backoff: { type: "exponential", delay: 10_000 },
    removeOnComplete: { age: 86_400 },
    removeOnFail: { age: 7 * 86_400 },
    jobId: data.campaignId, // one fan-out per campaign
  });
}

// ---------------------------------------------------------------------------
// Platform/transactional email (email verification, password reset). These are
// NOT tied to a customer workspace or the send quota — the worker delivers them
// straight through the configured provider. Durable retries via BullMQ.
// ---------------------------------------------------------------------------
export const SYSTEM_MAIL_QUEUE = "rootmail-system-mail";

export interface SystemMailJob {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Sender; defaults to no-reply@<ROOTMAIL_DOMAIN> in the worker when omitted. */
  from?: string | null;
  /**
   * An explicit Reply-To. Omitted → the worker's default: our Replies-inbox
   * capture address (else nothing, since no-reply@ is never a reply target),
   * which is what mail that says "just reply" wants, so it threads in Replies.
   */
  replyTo?: string | null;
  /**
   * What may stop this email. See SYSTEM_MAIL_CLASSES — "security" is the one
   * that a complaint must never be able to silence.
   *
   * Defaults to "transactional" when absent so a job enqueued by an older
   * process (a rolling deploy, a retry from before the upgrade) is treated
   * conservatively: gated normally, never accidentally promoted to security.
   */
  cls?: SystemMailClass;
  /**
   * Who this is about, for attribution in our own dashboard. Optional because
   * some platform mail (a signup verification) predates the account existing.
   */
  organizationId?: string | null;
}

let systemMailQueue: Queue<SystemMailJob> | undefined;
export function getSystemMailQueue(): Queue<SystemMailJob> {
  if (!systemMailQueue) {
    systemMailQueue = new Queue<SystemMailJob>(SYSTEM_MAIL_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  }
  return systemMailQueue;
}

/** Enqueue a platform email (verification, reset). Safe to await in a request
 * path; delivery + retries happen in the worker. */
export async function sendSystemEmail(job: SystemMailJob): Promise<void> {
  await getSystemMailQueue().add("send", job, {
    attempts: 5,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { age: 86_400, count: 1_000 },
    removeOnFail: { age: 7 * 86_400 },
  });
}

// ---------------------------------------------------------------------------
// Data retention — a repeatable daily sweep redacts/deletes messages older than
// each workspace's configured retention window. Concurrency 1 (one sweep at a
// time); default-disabled per workspace so it's a no-op until a policy is set.
// ---------------------------------------------------------------------------
export const RETENTION_QUEUE = "rootmail-retention";

let retentionQueue: Queue | undefined;
export function getRetentionQueue(): Queue {
  if (!retentionQueue) retentionQueue = new Queue(RETENTION_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return retentionQueue;
}

/** Register the repeatable retention sweep (idempotent — fixed repeat jobId). */
export async function scheduleRetentionSweep(everyMs = 24 * 60 * 60 * 1000): Promise<void> {
  await getRetentionQueue().add(
    "sweep",
    {},
    { repeat: { every: everyMs }, jobId: "retention-sweep", removeOnComplete: true, removeOnFail: { count: 50 } },
  );
}

// --- Lifecycle emails ------------------------------------------------------
// A repeatable daily sweep that sends conditional lifecycle email (usage-limit
// warnings, inactivity win-back), de-duplicated in Redis so nothing re-sends.
// ---------------------------------------------------------------------------
export const LIFECYCLE_QUEUE = "rootmail-lifecycle";

let lifecycleQueue: Queue | undefined;
export function getLifecycleQueue(): Queue {
  if (!lifecycleQueue)
    lifecycleQueue = new Queue(LIFECYCLE_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return lifecycleQueue;
}

/** Register the repeatable lifecycle-email sweep (idempotent — fixed repeat jobId). */
export async function scheduleLifecycleSweep(everyMs = 24 * 60 * 60 * 1000): Promise<void> {
  await getLifecycleQueue().add(
    "sweep",
    {},
    { repeat: { every: everyMs }, jobId: "lifecycle-sweep", removeOnComplete: true, removeOnFail: { count: 50 } },
  );
}

// --- Per-tenant reputation -------------------------------------------------
// A repeatable sweep scores every sending tenant against the same bands the
// dashboard shows and warns / throttles / pauses the ones going wrong. Fifteen
// minutes because the cost of being late is a shared provider account: this is
// the loop that has to notice a bad tenant before the mailbox providers do.
// ---------------------------------------------------------------------------
export const REPUTATION_QUEUE = "rootmail-reputation";

let reputationQueue: Queue | undefined;
export function getReputationQueue(): Queue {
  if (!reputationQueue)
    reputationQueue = new Queue(REPUTATION_QUEUE, { connection: bullConnection(), prefix: BULL_PREFIX });
  return reputationQueue;
}

/** Register the repeatable reputation sweep (idempotent — fixed repeat jobId). */
export async function scheduleReputationSweep(everyMs = 15 * 60 * 1000): Promise<void> {
  await getReputationQueue().add(
    "sweep",
    {},
    { repeat: { every: everyMs }, jobId: "reputation-sweep", removeOnComplete: true, removeOnFail: { count: 50 } },
  );
}

/**
 * Close every queue this process opened, and forget them.
 *
 * The counterpart to `closeDb()`, and it exists for the same reason: a BullMQ
 * `Queue` holds its own Redis connection, so a process that enqueued anything
 * never exits on its own. In a `node:test` run that does not fail — the suite
 * HANGS with no output, which reads as an infinite loop in the code under test
 * rather than an open handle. (`buildServer` already closes the rate-limit
 * client it owns for exactly this reason; the queues had no such hook because
 * until now no test enqueued.)
 *
 * Idempotent: safe to call when nothing was ever opened.
 */
export async function closeQueues(): Promise<void> {
  const open = [
    sendQueue,
    webhookQueue,
    sequenceQueue,
    campaignQueue,
    systemMailQueue,
    retentionQueue,
    lifecycleQueue,
    reputationQueue,
  ].filter((q): q is NonNullable<typeof q> => q !== undefined);

  sendQueue = undefined;
  webhookQueue = undefined;
  sequenceQueue = undefined;
  campaignQueue = undefined;
  systemMailQueue = undefined;
  retentionQueue = undefined;
  lifecycleQueue = undefined;
  reputationQueue = undefined;

  await Promise.allSettled(open.map((q) => q.close()));
}
