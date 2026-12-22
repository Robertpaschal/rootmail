import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { eq, like } from "drizzle-orm";
import { closeQueues, closeRedis, hashApiKey } from "@rootmail/core";
import { apiKeys, closeDb, db, organizations, workspaces } from "@rootmail/db";
import { buildServer } from "../server";
import { CANARY_KEY_NAME_PREFIX, mintCanaryKey, revokeCanaryKey, runCli } from "./canary-key";

const made: string[] = [];
after(async () => {
  for (const id of made) await db.delete(apiKeys).where(eq(apiKeys.id, id));
  await closeQueues(); await closeRedis(); await closeDb();
});

describe("canary:key", () => {
  it("mints a live key on the release-canary workspace that the API accepts, then revokes it to 401", async () => {
    const k = await mintCanaryKey();
    made.push(k.id);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, k.id));
    assert.equal(row.keyHash, hashApiKey(k.key));
    assert.ok(row.name.startsWith(CANARY_KEY_NAME_PREFIX));
    assert.equal(row.mode, "live");
    const [org] = await db.select({ isBeta: organizations.isBeta, isInternal: organizations.isInternal, betaInviteId: organizations.betaInviteId })
      .from(workspaces).innerJoin(organizations, eq(organizations.id, workspaces.organizationId)).where(eq(workspaces.id, k.workspaceId));
    assert.deepEqual(org, { isBeta: true, isInternal: false, betaInviteId: null }, "customer-shaped, beta, takes no seat");
    const again = await mintCanaryKey();
    made.push(again.id);
    assert.equal(again.workspaceId, k.workspaceId, "reused, not created again");

    const app = await buildServer();
    await app.ready();
    const auth = { authorization: `Bearer ${k.key}` };
    assert.equal((await app.inject({ method: "GET", url: "/v1/messages?limit=1", headers: auth })).statusCode, 200);
    // The canary's own send: transactional, to the SES simulator alias, same body shape as deploy-canary.sh.
    const send = await app.inject({
      method: "POST", url: "/v1/messages", headers: auth,
      payload: { to: "delivered@test.rootmail.dev", type: "transactional", subject: "rootmail canary (test)", html: '<p>Canary. <a href="https://rootmail.io/">rootmail.io</a></p>', text: "Canary.", tags: ["canary"], idempotency_key: `canary-test-${Date.now()}` },
    });
    assert.ok(send.statusCode >= 200 && send.statusCode < 300, send.body);
    assert.equal(await revokeCanaryKey(k.id), true);
    assert.equal((await app.inject({ method: "GET", url: "/v1/messages?limit=1", headers: auth })).statusCode, 401);
    await app.close();
  });

  it("revokes only release-canary keys", async () => {
    const [other] = await db.select({ id: apiKeys.id }).from(apiKeys).where(like(apiKeys.name, "Seed%")).limit(1);
    if (other) assert.equal(await revokeCanaryKey(other.id), false);
    assert.equal(await revokeCanaryKey("key_does_not_exist"), false);
  });

  it("revokes a stale canary key left by a run that died, on the next mint", async () => {
    const old = await mintCanaryKey(new Date(Date.now() - 2 * 60 * 60 * 1000));
    made.push(old.id);
    await db.update(apiKeys).set({ createdAt: new Date(Date.now() - 2 * 60 * 60 * 1000) }).where(eq(apiKeys.id, old.id));
    const fresh = await mintCanaryKey();
    made.push(fresh.id);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, old.id));
    assert.ok(row.revokedAt, "stale key revoked");
  });

  it("prints exactly one '<id> <key>' line on stdout for mint", async () => {
    const out: string[] = [];
    const code = await runCli(["mint"], { out: (l) => out.push(l), err: () => {} });
    assert.equal(code, 0);
    assert.equal(out.length, 1);
    assert.match(out[0], /^key_[A-Za-z0-9_-]+ rm_live_[A-Za-z0-9_-]+$/);
    made.push(out[0].split(" ")[0]);
    assert.equal(await runCli([], { out: () => {}, err: () => {} }), 2);
  });
});
