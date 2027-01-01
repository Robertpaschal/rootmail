import { test } from "node:test";
import assert from "node:assert/strict";
import { FAULTS_HIGH, faultLevel, noteFault } from "./faults";

function fakeRedis() {
  const data = new Map<string, number>();
  return {
    incr: async (k: string) => { data.set(k, (data.get(k) ?? 0) + 1); return data.get(k)!; },
    expire: async () => 1,
    mget: async (...ks: string[]) => ks.map((k) => data.get(k)?.toString() ?? null),
  } as never;
}

test("a few faults stay quiet, a burst is high, and it clears by itself", async () => {
  const redis = fakeRedis();
  const now = 600_000 * 100 + 599_000; // a second before the bucket turns
  for (let i = 0; i < FAULTS_HIGH - 1; i++) await noteFault(redis, now);
  assert.equal(await faultLevel(redis, now), "ok");
  await noteFault(redis, now + 2_000); // the next bucket: still one burst
  assert.equal(await faultLevel(redis, now + 2_000), "high");
  assert.equal(await faultLevel(redis, now + 1_200_000), "ok");
});

test("a Redis that is down never turns one fault into two", async () => {
  await noteFault({ incr: async () => { throw new Error("down"); }, expire: async () => 1 } as never);
});
