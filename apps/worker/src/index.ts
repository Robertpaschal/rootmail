import "./db-pool";
import { type ConnectionOptions, DelayedError, Worker } from "bullmq";
import {
  BULL_PREFIX,
  CAMPAIGN_QUEUE,
  type CampaignJob,
  createRedis,
  env,
  LIFECYCLE_QUEUE,
  PROVIDER_CHANGED_CHANNEL,
  REPUTATION_QUEUE,
  RETENTION_QUEUE,
  scheduleLifecycleSweep,
  scheduleReputationSweep,
  scheduleRetentionSweep,
  scheduleSequenceTick,
  SEND_QUEUE,
  SEQUENCE_QUEUE,
  type SendJobData,
  SYSTEM_MAIL_QUEUE,
  type SystemMailJob,
  WEBHOOK_QUEUE,
  getRedis,
  noteFault,
  writeWorkerBeat,
} from "@rootmail/core";
import { betaReplyCaptureAvailable, closeDb } from "@rootmail/db";
import { processCampaignSend } from "./campaigns";
import { processLifecycleSweep } from "./lifecycle";
import { processSend } from "./pipeline";
import { closeAuthContentVault } from "@rootmail/core";
import { reconcileAuthMessages } from "./auth-reconcile";
import { forgetOrgProvider } from "./providers/for-org";
import { processDnsDriftSweep } from "./dns-drift";
import { processOwnAccountSweep } from "./own-accounts";
import { processReputationSweep } from "./reputation";
import { processWorkspaceReputationSweep } from "./workspace-reputation";
import { processRetentionSweep } from "./retention";
import { processSequenceTick } from "./sequences";
import { sendWaitingConfirmations } from "./waiting-signups";
import { processSystemMail } from "./system-mail";
import { processWebhookJob } from "./webhooks";
import { startWorkerHealth } from "./health";

const connection = createRedis() as unknown as ConnectionOptions;

// Drop a cached sending provider the moment the API says it changed.
const providerChanges = createRedis();
providerChanges.subscribe(PROVIDER_CHANGED_CHANNEL).catch((err: Error) =>
  console.error("[sending-provider] could not subscribe to provider changes:", err.message),
);
providerChanges.on("message", (_channel: string, organizationId: string) => forgetOrgProvider(organizationId));

const worker = new Worker<SendJobData>(
  SEND_QUEUE,
  async (job) => {
    await processSend(job.data);
  },
  { connection, prefix: BULL_PREFIX, concurrency: 10 },
);

worker.on("ready", () => {
  console.log(`rootmail worker ready — queue "${SEND_QUEUE}", provider "${env.MAIL_PROVIDER}"`);
  // Say it at boot, not one refused send at a time: without a capture domain no
  // reply can be routed back, and every send from a beta address is refused.
  if (!betaReplyCaptureAvailable()) {
    console.error(
      "[reply-capture] INBOUND_DOMAIN is unset or not a hostname on this worker: replies cannot be captured, and sends from Rootmail beta addresses will be refused until it is set.",
    );
  }
});
worker.on("completed", (job) => console.log(`✓ processed send job ${job.data.messageId} (job ${job.id})`));
worker.on("failed", (job, err) =>
  console.error(`✗ failed ${job?.data.messageId} (job ${job?.id}): ${err.message}`),
);
worker.on("error", (err) => console.error("worker error:", err.message));

// Outbound dev webhooks run on their own queue + connection.
const webhookWorker = new Worker(
  WEBHOOK_QUEUE,
  async (job) => {
    await processWebhookJob(job);
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 5 },
);
webhookWorker.on("ready", () => console.log(`rootmail webhook worker ready — queue "${WEBHOOK_QUEUE}"`));
webhookWorker.on("error", (err) => console.error("webhook worker error:", err.message));

// Sequences: a repeatable tick advances all due enrollments (concurrency 1 so
// ticks never overlap).
const sequenceWorker = new Worker(
  SEQUENCE_QUEUE,
  async (job) => {
    if (job.name === "tick") {
      await reconcileAuthMessages().catch(() => console.error("[auth] reconciliation unavailable"));
      await processSequenceTick();
      await sendWaitingConfirmations();
    }
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 1 },
);
sequenceWorker.on("ready", () => {
  console.log(`rootmail sequence worker ready — queue "${SEQUENCE_QUEUE}"`);
  void scheduleSequenceTick();
});
sequenceWorker.on("error", (err) => console.error("sequence worker error:", err.message));

// Campaigns: one job fans a campaign out to its whole list.
const campaignWorker = new Worker<CampaignJob>(
  CAMPAIGN_QUEUE,
  async (job, token) => {
    const waitUntil = await processCampaignSend(job.data);
    if (!waitUntil) return;
    // Same job, later: a cancel or a new time still finds it.
    await job.moveToDelayed(waitUntil.getTime(), token);
    throw new DelayedError();
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 3 },
);
campaignWorker.on("ready", () => console.log(`rootmail campaign worker ready — queue "${CAMPAIGN_QUEUE}"`));
campaignWorker.on("error", (err) => console.error("campaign worker error:", err.message));

// Platform/transactional email (verification, password reset) on its own queue.
const systemMailWorker = new Worker<SystemMailJob>(
  SYSTEM_MAIL_QUEUE,
  async (job) => {
    await processSystemMail(job.data);
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 5 },
);
systemMailWorker.on("ready", () =>
  console.log(`rootmail system-mail worker ready — queue "${SYSTEM_MAIL_QUEUE}"`),
);
// Verification and reset emails are how someone gets in. Giving up on one is ours.
systemMailWorker.on("failed", (job) => {
  if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) void noteFault(getRedis());
});
systemMailWorker.on("error", (err) => console.error("system-mail worker error:", err.message));

// Data retention: a repeatable daily sweep redacts/deletes messages past each
// workspace's retention window (no-op until a workspace opts in). Concurrency 1.
const retentionWorker = new Worker(
  RETENTION_QUEUE,
  async (job) => {
    if (job.name === "sweep") await processRetentionSweep();
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 1 },
);
retentionWorker.on("ready", () => {
  console.log(`rootmail retention worker ready — queue "${RETENTION_QUEUE}"`);
  void scheduleRetentionSweep();
});
retentionWorker.on("error", (err) => console.error("retention worker error:", err.message));

// Lifecycle emails: a repeatable daily sweep sends conditional usage-warning +
// inactivity win-back email (Redis-deduped, verified owners only). Concurrency 1.
const lifecycleWorker = new Worker(
  LIFECYCLE_QUEUE,
  async (job) => {
    if (job.name === "sweep") await processLifecycleSweep();
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 1 },
);
lifecycleWorker.on("ready", () => {
  console.log(`rootmail lifecycle worker ready — queue "${LIFECYCLE_QUEUE}"`);
  void scheduleLifecycleSweep();
});
lifecycleWorker.on("error", (err) => console.error("lifecycle worker error:", err.message));

// Per-tenant reputation: a repeatable 15-minute sweep scores every sending tenant
// and warns / throttles / pauses the ones going wrong. Concurrency 1 — two
// overlapping sweeps could both decide to transition the same tenant and notify
// its operator twice for one crossing.
const reputationWorker = new Worker(
  REPUTATION_QUEUE,
  async (job) => {
    if (job.name === "sweep") {
      await processReputationSweep();
      // Ordinary senders — everyone not sending under a sub-tenant, which is
      // most accounts. Same rules, same window, same thresholds.
      await processWorkspaceReputationSweep();
      // Platforms on their own Amazon, Mailgun or SMTP account: clients that
      // still need setting up there, and pauses Amazon made by itself.
      await processOwnAccountSweep();
      // Same job, same concurrency-1 queue: two sweeps that both write
      // sub_tenants and both mail the operator must never overlap.
      await processDnsDriftSweep();
    }
  },
  { connection: createRedis() as unknown as ConnectionOptions, prefix: BULL_PREFIX, concurrency: 1 },
);
reputationWorker.on("ready", () => {
  console.log(`rootmail reputation worker ready — queue "${REPUTATION_QUEUE}"`);
  void scheduleReputationSweep();
});
reputationWorker.on("error", (err) => console.error("reputation worker error:", err.message));

const stopHealth = startWorkerHealth([
  worker, webhookWorker, sequenceWorker, campaignWorker, systemMailWorker,
  retentionWorker, lifecycleWorker, reputationWorker,
], undefined, () => writeWorkerBeat(getRedis()));

const shutdown = async (signal: string) => {
  await stopHealth();
  console.log(`${signal} received — closing worker`);
  await worker.close();
  await webhookWorker.close();
  await sequenceWorker.close();
  await campaignWorker.close();
  await systemMailWorker.close();
  await retentionWorker.close();
  await lifecycleWorker.close();
  await reputationWorker.close();
  providerChanges.disconnect();
  await closeAuthContentVault();
  await closeDb();
  process.exit(0);
};
process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
