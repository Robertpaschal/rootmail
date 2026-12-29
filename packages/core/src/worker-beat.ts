import type { Redis } from "ioredis";

/**
 * The worker's sign of life, shared through Redis so something outside the
 * worker can see it. Without this a stopped worker is invisible from outside:
 * the API keeps accepting mail, the site is up, and nothing is sent.
 */
const KEY = "rootmail:worker:beat";
export const WORKER_BEAT_STALE_MS = 90_000;
/** Kept a day, so "stopped a while ago" reads as stale and not as never started. */
const TTL_SECONDS = 86_400;

export async function writeWorkerBeat(redis: Pick<Redis, "set">, now = Date.now()): Promise<void> {
  await redis.set(KEY, String(now), "EX", TTL_SECONDS);
}

export type WorkerBeat = "ok" | "stale" | "unknown";

export async function readWorkerBeat(redis: Pick<Redis, "get">, now = Date.now()): Promise<WorkerBeat> {
  const at = Number(await redis.get(KEY));
  if (!at) return "unknown";
  return now - at <= WORKER_BEAT_STALE_MS ? "ok" : "stale";
}
