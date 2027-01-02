import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { type ProviderEvent, useBillingProvider } from "@rootmail/billing";
import { FakeProvider } from "@rootmail/billing/fake";
import { closeQueues, closeRedis, env, hashApiKey, limitWarningEmail, purchasesOpen } from "@rootmail/core";
import {
  apiKeys,
  billingEvents,
  closeDb,
  db,
  memberships,
  type Organization,
  organizations,
  subTenants,
  users,
  workspaces,
} from "@rootmail/db";
import { createSession } from "../lib/auth";
import { buildServer } from "../server";

/**
 * Plans over the real HTTP stack: what a page shows, what a purchase does and
 * what a smaller plan switches off. The payment provider keeps its books in
 * memory, so nothing here can charge anyone, and nothing is sent.
 */

const S = `bapi${Date.now()}`;
let n = 0;
const orgs: string[] = [];
const people: string[] = [];
let app: Awaited<ReturnType<typeof buildServer>>;
let provider: FakeProvider;
const saved = { nodeEnv: env.NODE_ENV, stripeKey: env.STRIPE_SECRET_KEY };

interface Fixture {
  org: string;
  ws: string;
  key: string;
  owner: string;
  member: string;
}
async function account(set: Partial<typeof organizations.$inferInsert> = {}): Promise<Fixture> {
  const id = `${S}${++n}`;
  const f = { org: `org_${id}`, ws: `ws_${id}`, key: `rm_live_${id}`, owner: `usr_${id}a`, member: `usr_${id}b` };
  orgs.push(f.org);
  people.push(f.owner, f.member);
  await db.insert(organizations).values({ id: f.org, name: "Plan test", slug: f.org, ...set });
  await db.insert(workspaces).values({ id: f.ws, organizationId: f.org, name: "Live", slug: f.ws, environment: "live" });
  await db.insert(apiKeys).values({
    id: `key_${id}`, workspaceId: f.ws, name: "fixture", prefix: "rm_live", keyHash: hashApiKey(f.key), last4: f.key.slice(-4), mode: "live",
  });
  for (const [i, uid] of [f.owner, f.member].entries()) {
    await db.insert(users).values({ id: uid, email: `${uid}@example.test`, emailVerifiedAt: new Date() });
    await db.insert(memberships).values({ id: `mem_${uid}`, userId: uid, organizationId: f.org, role: i ? "admin" : "owner" });
  }
  return f;
}
const call = (token: string, method: "GET" | "POST" | "PUT" | "PATCH", url: string, payload?: Record<string, unknown>) =>
  app.inject({ method, url, headers: { authorization: `Bearer ${token}` }, payload });
const addClient = (f: Fixture, i: number) =>
  call(f.key, "POST", "/v1/sub-tenants", { name: `Client ${i}`, sending_domain: `c${i}-${f.org.replace(/_/g, "-")}.example` });
const read = async (f: Fixture): Promise<Organization> =>
  (await db.select().from(organizations).where(eq(organizations.id, f.org)))[0];
const notice = (event: ProviderEvent) =>
  app.inject({ method: "POST", url: "/v1/webhooks/stripe", headers: { "stripe-signature": "x", "content-type": "application/json" }, payload: JSON.stringify(event) });
const order = (o: Record<string, unknown> = {}) => ({ order: { blocks: 0, people: 0, interval: "month", extras: {}, ...o } });
let ev = 0;
async function buy(f: Fixture, o: Record<string, unknown>) {
  const res = await call(f.key, "POST", "/v1/billing/change", order(o));
  assert.equal(res.json().state, "checkout", res.body);
  const paid = await notice({ id: `evt_${S}_${++ev}`, type: "subscription", subscription: provider.pay() });
  assert.equal(paid.statusCode, 200, paid.body);
}

before(async () => {
  app = await buildServer();
  await app.ready();
});
beforeEach(() => {
  provider = new FakeProvider();
  useBillingProvider(provider);
});
after(async () => {
  useBillingProvider(undefined);
  Object.assign(env, { NODE_ENV: saved.nodeEnv, STRIPE_SECRET_KEY: saved.stripeKey });
  await app?.close();
  await db.delete(organizations).where(inArray(organizations.id, orgs));
  await db.delete(users).where(inArray(users.id, people));
  await db.delete(billingEvents).where(inArray(billingEvents.stripeEventId, Array.from({ length: ev + 5 }, (_, i) => `evt_${S}_${i}`)));
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("the price list", () => {
  it("is public and carries every price a page needs", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/pricing" });
    assert.equal(res.statusCode, 200);
    const body = res.json();
    assert.equal(body.object, "pricing");
    assert.equal(res.headers["access-control-allow-origin"], "*"); // the developers site reads it in the browser
    assert.equal(typeof body.beta.active, "boolean");
    assert.ok(body.version);
  });
});

describe("clients", () => {
  it("Free holds three, then says what Paid includes", async () => {
    const f = await account();
    for (const i of [1, 2, 3]) assert.equal((await addClient(f, i)).statusCode, 201);
    const res = await addClient(f, 4);
    assert.equal(res.statusCode, 402, res.body);
    const { details, message } = res.json().error;
    assert.equal(details.limit, "clients");
    assert.equal(details.used, 3);
    assert.equal(details.allowed, 3);
    assert.match(details.raise_url, /\/billing\/change$/);
    assert.match(message, /Paid includes 10/);
  });

  it("offers nothing that can't be bought while paid plans are closed", async () => {
    const f = await account();
    for (const i of [1, 2, 3]) assert.equal((await addClient(f, i)).statusCode, 201);
    const was = { mode: env.NODE_ENV, key: env.STRIPE_SECRET_KEY };
    Object.assign(env, { NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_test_x" });
    try {
      const { message } = (await addClient(f, 4)).json().error;
      assert.match(message, /Paid plans aren't open yet/);
      assert.doesNotMatch(message, /\$1 each/);
      for (const meter of ["emails", "marketing", "people"] as const) {
        const mail = limitWarningEmail("Ada", { meter, mark: 100, used: 3000, allowed: 3000, paid: false, canPassEmails: false });
        assert.doesNotMatch(mail.text, /block of 25,000|move up/i, meter);
      }
    } finally {
      Object.assign(env, { NODE_ENV: was.mode, STRIPE_SECRET_KEY: was.key });
    }
  });

  it("a beta tester has no limit", async () => {
    const f = await account({ isBeta: true });
    for (const i of [1, 2, 3, 4, 5]) assert.equal((await addClient(f, i)).statusCode, 201);
  });
});

describe("buying, changing and cancelling", () => {
  it("opens a checkout, starts on the provider's notice and shows the bill", async () => {
    const f = await account();
    const preview = await call(f.key, "POST", "/v1/billing/preview", order({ blocks: 2 }).order);
    assert.equal(preview.json().today_cents, 1_600, preview.body);
    await buy(f, { blocks: 2, people: 1_000 });
    const b = (await call(f.key, "GET", "/v1/billing")).json();
    assert.equal(b.plan.standing, "paid");
    assert.equal(b.limits.emails, 50_000);
    assert.equal(b.limits.people, 1_000);
    assert.equal(b.bill.cents, 2_400);
    assert.equal(b.spending_limit.cents, 1_600);
    assert.equal(b.spending_limit.is_default, true);
    assert.equal(b.limits.clients, 1_000);
  });

  it("handles the same notice once", async () => {
    const f = await account();
    await call(f.key, "POST", "/v1/billing/change", order({ blocks: 1 }));
    const event: ProviderEvent = { id: `evt_${S}_${++ev}`, type: "subscription", subscription: provider.pay() };
    await notice(event);
    assert.equal((await notice(event)).json().duplicate, true);
  });

  it("cancelling waits for the end of the period and can be undone", async () => {
    const f = await account();
    await buy(f, { blocks: 1 });
    const res = await call(f.key, "POST", "/v1/billing/change", order());
    assert.equal(res.json().state, "changed");
    assert.ok(res.json().later_at);
    let b = (await call(f.key, "GET", "/v1/billing")).json();
    assert.equal(b.plan.blocks, 1, "nothing is lost before the period ends");
    assert.equal(b.plan.pending.blocks, 0);
    b = (await call(f.key, "POST", "/v1/billing/keep")).json();
    assert.equal(b.plan.pending, null);
  });

  it("sets, clears and refuses a spending limit", async () => {
    const f = await account();
    await buy(f, { blocks: 1 });
    assert.equal((await call(f.key, "PUT", "/v1/billing/spending-limit", { cents: 0 })).json().limits.extra_emails, 0);
    assert.equal((await call(f.key, "PUT", "/v1/billing/spending-limit", { cents: null })).json().limits.extra_emails, 20_000);
    assert.equal((await call(f.key, "PUT", "/v1/billing/spending-limit", { cents: -1 })).statusCode, 422);
  });

  it("a refused renewal makes the account late; a refused first card doesn't", async () => {
    const f = await account();
    await buy(f, { blocks: 1 });
    const org = await read(f);
    const failed = (subscriptionId: string | null): ProviderEvent => ({
      id: `evt_${S}_${++ev}`, type: "payment_failed", customerId: org.billingCustomerId!, subscriptionId, cents: 800, invoiceUrl: null,
    });
    await notice(failed("sub_other"));
    assert.equal((await read(f)).pastDueSince, null);
    await notice(failed(org.billingSubscriptionId));
    const late = await read(f);
    assert.ok(late.pastDueSince);
    await notice(failed(org.billingSubscriptionId));
    assert.deepEqual((await read(f)).pastDueSince, late.pastDueSince, "the clock starts once");
    const b = (await call(f.key, "GET", "/v1/billing")).json();
    assert.equal(b.limits.emails, 25_000, "nothing changes in the first days");
    assert.ok(b.plan.late.free_limits_at);
  });
});

describe("choosing who stays active", () => {
  it("a client left out can't send and comes back when there's room", async () => {
    const f = await account();
    const ids: string[] = [];
    for (const i of [1, 2, 3]) ids.push((await addClient(f, i)).json().id);
    const off = await call(f.key, "PATCH", `/v1/sub-tenants/${ids[0]}`, { active_on_plan: false });
    assert.equal(off.json().active_on_plan, false, off.body);
    const fourth = await addClient(f, 4);
    assert.equal(fourth.statusCode, 201, "its place is free for another");
    const back = await call(f.key, "PATCH", `/v1/sub-tenants/${ids[0]}`, { active_on_plan: true });
    assert.equal(back.statusCode, 402);
    await db.delete(subTenants).where(eq(subTenants.id, fourth.json().id));
    assert.equal((await call(f.key, "PATCH", `/v1/sub-tenants/${ids[0]}`, { active_on_plan: true })).json().active_on_plan, true);
  });

  it("a member left out can't open the account and is told who can fix it; an owner always can", async () => {
    const f = await account();
    const owner = (await createSession(f.owner, f.ws)).token;
    const member = (await createSession(f.member, f.ws)).token;
    assert.equal((await call(member, "GET", "/v1/billing")).statusCode, 200);
    assert.equal((await call(owner, "PATCH", `/v1/members/mem_${f.owner}`, { active_on_plan: false })).statusCode, 400);
    assert.equal((await call(owner, "PATCH", `/v1/members/mem_${f.member}`, { active_on_plan: false })).json().active_on_plan, false);
    const shut = await call(member, "GET", "/v1/billing");
    assert.equal(shut.statusCode, 401);
    assert.match(shut.body, /Ask its owner/);
    await call(owner, "PATCH", `/v1/members/mem_${f.member}`, { active_on_plan: true });
    assert.equal((await call(member, "GET", "/v1/billing")).statusCode, 200);
  });
});

describe("when nothing can be bought", () => {
  it("production sells only with a live key", () => {
    assert.equal(purchasesOpen({ NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_test_x" }), false);
    assert.equal(purchasesOpen({ NODE_ENV: "production", STRIPE_SECRET_KEY: "rk_test_x" }), false);
    assert.equal(purchasesOpen({ NODE_ENV: "production" }), false);
    assert.equal(purchasesOpen({ NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_live_x" }), true);
    assert.equal(purchasesOpen({ NODE_ENV: "test", STRIPE_SECRET_KEY: "sk_test_x" }), true);
  });

  it("refuses to buy or add, says so on the page, and still lets a customer pay less", async () => {
    const free = await account();
    const paying = await account();
    await buy(paying, { blocks: 2 });
    env.NODE_ENV = "production";
    env.STRIPE_SECRET_KEY = "sk_test_never_called";
    try {
      const first = await call(free.key, "POST", "/v1/billing/change", order({ blocks: 1 }));
      assert.equal(first.statusCode, 403, first.body);
      assert.equal(first.json().error.type, "purchases_closed");
      assert.equal((await call(paying.key, "POST", "/v1/billing/change", order({ blocks: 3 }))).statusCode, 403);
      assert.equal((await call(free.key, "GET", "/v1/billing")).json().purchases_open, false);
      assert.equal((await call(paying.key, "POST", "/v1/billing/change", order({ blocks: 1 }))).json().state, "changed");
    } finally {
      env.NODE_ENV = saved.nodeEnv;
      env.STRIPE_SECRET_KEY = saved.stripeKey;
    }
    assert.equal((await read(free)).transactionalBlocks, 0);
  });
});
