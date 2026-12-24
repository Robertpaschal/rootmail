import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { closeQueues, closeRedis, env, hashApiKey, purchasesOpen } from "@rootmail/core";
import { apiKeys, closeDb, db, orgAddons, organizations, subTenants, workspaces } from "@rootmail/db";
import { buildServer } from "../server";

/**
 * Two ways the plan rules contradicted the beta.
 *
 * 1. A tester was let through the client-domain gate and then refused by the
 *    ceiling behind it ("You've reached your 0 sub-tenant limit"), because the
 *    ceiling read a plan testers are not on. It goes through the real HTTP stack:
 *    each check was right alone, and only the route shows them disagreeing.
 * 2. Production runs a Stripe test key, whose public test card would have bought
 *    a paid plan for nothing.
 *
 * Nothing is sent and Stripe is never called.
 */

const SUFFIX = `bpa${Date.now()}`;
const BETA = { org: `org_b_${SUFFIX}`, ws: `ws_b_${SUFFIX}`, key: `rm_test_b_${SUFFIX}` };
const FREE = { org: `org_f_${SUFFIX}`, ws: `ws_f_${SUFFIX}`, key: `rm_test_f_${SUFFIX}` };
const PACK = { org: `org_p_${SUFFIX}`, ws: `ws_p_${SUFFIX}`, key: `rm_test_p_${SUFFIX}` };
const ALL = [BETA, FREE, PACK];

let app: Awaited<ReturnType<typeof buildServer>>;
const previous = { nodeEnv: env.NODE_ENV, stripeKey: env.STRIPE_SECRET_KEY };

const post = (key: string, url: string, payload: Record<string, unknown>) =>
  app.inject({ method: "POST", url, headers: { authorization: `Bearer ${key}` }, payload });
const addClient = (key: string, n: number) =>
  post(key, "/v1/sub-tenants", { name: `Client ${n}`, sending_domain: `client${n}-${key.replace(/_/g, "-")}.example` });

before(async () => {
  for (const f of ALL) {
    await db.insert(organizations).values({ id: f.org, name: "Plan access", slug: f.org, isBeta: f === BETA });
    await db.insert(workspaces).values({ id: f.ws, organizationId: f.org, name: "Fixture", slug: f.ws, environment: "test" });
    await db.insert(apiKeys).values({
      id: `key_${f.ws}`,
      workspaceId: f.ws,
      name: "fixture",
      prefix: "rm_test",
      keyHash: hashApiKey(f.key),
      last4: f.key.slice(-4),
      mode: "test",
    });
  }
  await db.insert(orgAddons).values({ id: `adn_${SUFFIX}`, organizationId: PACK.org, addonId: "subtenant_pack", quantity: 1 });
  app = await buildServer();
  await app.ready();
});

after(async () => {
  env.NODE_ENV = previous.nodeEnv;
  env.STRIPE_SECRET_KEY = previous.stripeKey;
  await app?.close();
  await db.delete(subTenants).where(inArray(subTenants.workspaceId, ALL.map((f) => f.ws)));
  await db.delete(organizations).where(inArray(organizations.id, ALL.map((f) => f.org)));
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("client domains", () => {
  it("lets a beta tester add clients", async () => {
    for (const n of [1, 2]) {
      const res = await addClient(BETA.key, n);
      assert.equal(res.statusCode, 201, res.body);
    }
  });

  it("still locks an account that is neither a tester nor a buyer", async () => {
    const res = await addClient(FREE.key, 1);
    assert.equal(res.statusCode, 402, res.body);
    assert.equal(res.json().error.type, "feature_locked");
  });

  it("still holds a buyer to what they bought", async () => {
    assert.equal((await addClient(PACK.key, 1)).statusCode, 201);
    const second = await addClient(PACK.key, 2);
    assert.equal(second.statusCode, 402, second.body);
    assert.equal(second.json().error.details.feature, "sub_tenant_capacity");
  });
});

describe("buying while payments are in test mode", () => {
  it("is closed only for a test key in production", () => {
    assert.equal(purchasesOpen({ NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_test_x" }), false);
    assert.equal(purchasesOpen({ NODE_ENV: "production", STRIPE_SECRET_KEY: "rk_test_x" }), false);
    assert.equal(purchasesOpen({ NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_live_x" }), true);
    assert.equal(purchasesOpen({ NODE_ENV: "production" }), true);
    assert.equal(purchasesOpen({ NODE_ENV: "test", STRIPE_SECRET_KEY: "sk_test_x" }), true);
  });

  it("refuses every way to buy and grants nothing, while free changes still work", async () => {
    env.NODE_ENV = "production";
    env.STRIPE_SECRET_KEY = "sk_test_never_called";
    try {
      const attempts: [string, Record<string, unknown>][] = [
        ["/v1/billing/checkout/embedded", { kind: "wing", wing: "transactional", tier_id: "tx_blocks", blocks: 2 }],
        ["/v1/billing/checkout/embedded", { kind: "wing", wing: "marketing", tier_id: "mk_starter", contacts: 1000 }],
        ["/v1/billing/checkout/embedded", { kind: "addons", addons: { extra_seat: 1 } }],
        ["/v1/billing/wing/checkout", { wing: "transactional", tier_id: "tx_blocks", blocks: 1 }],
        ["/v1/billing/addons", { addon_id: "extra_seat", quantity: 1 }],
      ];
      for (const [url, body] of attempts) {
        const res = await post(FREE.key, url, body);
        assert.equal(res.statusCode, 403, `${url} ${JSON.stringify(body)} → ${res.body}`);
        assert.equal(res.json().error.type, "purchases_closed");
      }
      const drop = await post(FREE.key, "/v1/billing/wing/checkout", { wing: "transactional", tier_id: "tx_free" });
      assert.equal(drop.statusCode, 200, drop.body);
    } finally {
      env.NODE_ENV = previous.nodeEnv;
      env.STRIPE_SECRET_KEY = previous.stripeKey;
    }
    const [org] = await db.select().from(organizations).where(eq(organizations.id, FREE.org));
    assert.equal(org.transactionalBlocks ?? 0, 0);
    assert.deepEqual(await db.select().from(orgAddons).where(eq(orgAddons.organizationId, FREE.org)), []);
  });
});
