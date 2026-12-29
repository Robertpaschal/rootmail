import { test } from "node:test";
import assert from "node:assert/strict";
import { readWorkerBeat, WORKER_BEAT_STALE_MS, writeWorkerBeat } from "./worker-beat";

function fakeRedis() {
  const data = new Map<string, string>();
  return {
    set: async (k: string, v: string) => { data.set(k, v); return "OK"; },
    get: async (k: string) => data.get(k) ?? null,
  } as never;
}

test("a worker that has never reported is unknown, not healthy", async () => {
  assert.equal(await readWorkerBeat(fakeRedis()), "unknown");
});

test("a recent beat is ok and an old one is stale", async () => {
  const redis = fakeRedis();
  await writeWorkerBeat(redis, 1_000_000);
  assert.equal(await readWorkerBeat(redis, 1_000_000 + WORKER_BEAT_STALE_MS), "ok");
  assert.equal(await readWorkerBeat(redis, 1_000_001 + WORKER_BEAT_STALE_MS), "stale");
});
