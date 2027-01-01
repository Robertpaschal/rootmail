import type { Redis } from "ioredis";

/**
 * Faults that are ours, counted so somebody is told: an API request that ended
 * in an unexpected 500, or an account email (verify, reset) that was given up
 * on. Not a customer's own mistakes, and not a refusal we meant.
 *
 * Counted in ten-minute buckets in Redis; /health says one word about them and
 * the outside uptime check reads it. The detail stays in the logs.
 */
const BUCKET_MS = 600_000;
export const FAULTS_HIGH = 5;
const key = (bucket: number) => `rootmail:faults:${bucket}`;

/** Best-effort: counting a fault must never cause another. */
export async function noteFault(redis: Pick<Redis, "incr" | "expire">, now = Date.now()): Promise<void> {
  const k = key(Math.floor(now / BUCKET_MS));
  try {
    if ((await redis.incr(k)) === 1) await redis.expire(k, 3 * (BUCKET_MS / 1000));
  } catch {
    // Redis being down is reported by its own check.
  }
}

/** Over this bucket and the one before, so a burst across the edge still counts. */
export async function faultLevel(redis: Pick<Redis, "mget">, now = Date.now()): Promise<"ok" | "high"> {
  const bucket = Math.floor(now / BUCKET_MS);
  const counts = await redis.mget(key(bucket), key(bucket - 1));
  return counts.reduce((sum, n) => sum + Number(n ?? 0), 0) >= FAULTS_HIGH ? "high" : "ok";
}
