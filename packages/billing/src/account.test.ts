import assert from "node:assert/strict";
import { after, afterEach, before, describe, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { closeQueues, closeRedis, newId } from "@rootmail/core";
import {
  activeClientCount,
  activeMemberCount,
  closeDb,
  currentPeriod,
  db,
  entitlementsFor,
  memberships,
  type Organization,
  organizations,
  orgAddons,
  recordSends,
  reserveSends,
  subTenants,
  usageForOrg,
  usageRecords,
  users,
  workspaces,
} from "@rootmail/db";
import { applySubscription, billExtraEmails, chaseLatePayment, matchClients } from "./account";
import { changePlan, keepPlan, previewChange } from "./change";
import { FakeProvider } from "./fake";
import type { WantedOrder } from "./orders";

/**
 * A customer's whole life with a plan, against a real database and a provider
 * that keeps its books in memory. No test here can charge anyone.
 */

const TAG = `bil${Date.now()}`;
let n = 0;
let provider: FakeProvider;
const made: string[] = [];
const madeUsers: string[] = [];

const want = (o: Partial<WantedOrder> = {}): WantedOrder => ({ blocks: 0, people: 0, interval: "month", extras: {}, ...o });
const opts = () => ({ provider, returnUrl: "https://app.example/billing" });
const read = async (id: string): Promise<Organization> =>
  (await db.select().from(organizations).where(eq(organizations.id, id)))[0];

async function account(set: { clients?: number; members?: number } = {}): Promise<{ id: string; ws: string }> {
  const id = `org_${TAG}_${++n}`;
  const ws = `ws_${TAG}_${n}`;
  made.push(id);
  await db.insert(organizations).values({ id, name: "Billing test", slug: id });
  await db.insert(workspaces).values({ id: ws, organizationId: id, name: "Live", slug: ws, environment: "live" });
  for (let i = 0; i < (set.members ?? 1); i++) {
    const uid = `usr_${TAG}_${n}_${i}`;
    madeUsers.push(uid);
    await db.insert(users).values({ id: uid, email: `${uid}@example.com`, name: null, emailVerifiedAt: new Date() });
    await db.insert(memberships).values({
      id: newId("membership"), userId: uid, organizationId: id, role: i === 0 ? "owner" : "member",
      createdAt: new Date(Date.UTC(2026, 0, i + 1)),
    });
  }
  await addClients(ws, set.clients ?? 0);
  return { id, ws };
}
async function addClients(ws: string, count: number) {
  for (let i = 0; i < count; i++) {
    const id = newId("subTenant");
    await db.insert(subTenants).values({
      id, workspaceId: ws, name: `Client ${i}`, sendingDomain: `${id.toLowerCase()}.example`, status: "verified",
      verificationToken: "t", dkimSelector: "s", dkimPublicKey: "p", dkimPrivateKey: "k",
    });
  }
}
/** Buy and pay, the way the checkout and the provider's notice do. */
async function buy(id: string, order: WantedOrder) {
  const res = await changePlan(await read(id), order, opts());
  assert.equal(res.state, "checkout");
  await applySubscription(provider.pay(), "stripe");
}

before(() => {
  provider = new FakeProvider();
});
afterEach(() => {
  provider = new FakeProvider();
});
after(async () => {
  await db.delete(organizations).where(inArray(organizations.id, made));
  await db.delete(users).where(inArray(users.id, madeUsers));
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("buying", () => {
  it("gives nothing until it is paid, then everything at once", async () => {
    const { id } = await account();
    const res = await changePlan(await read(id), want({ blocks: 4, extras: { sso_scim: 1 } }), opts());
    assert.equal(res.state, "checkout");
    assert.equal((await entitlementsFor(await read(id))).standing, "free");

    await applySubscription(provider.pay(), "stripe");
    const org = await read(id);
    const e = await entitlementsFor(org);
    assert.equal(e.standing, "paid");
    assert.equal(e.emails, 100_000);
    assert.equal(e.extras.sso_scim, 1);
    assert.ok(org.paidSince);
    assert.equal(org.billingSubscriptionId, provider.subs.keys().next().value);
  });

  it("opening the checkout twice changes nothing and gives nothing", async () => {
    const { id } = await account();
    await changePlan(await read(id), want({ blocks: 1 }), opts());
    await changePlan(await read(id), want({ blocks: 1 }), opts());
    assert.equal(provider.checkouts.length, 2);
    assert.equal((await read(id)).transactionalBlocks, 0);
    assert.equal(provider.calls.filter((c) => c.what !== "checkout").length, 0);
  });

  it("the same notice twice leaves the same account", async () => {
    const { id } = await account();
    await buy(id, want({ blocks: 2, people: 3_000, extras: { compliance: 1 } }));
    const once = await read(id);
    await applySubscription([...provider.subs.values()][0], "stripe");
    const twice = await read(id);
    assert.deepEqual({ ...twice, updatedAt: null }, { ...once, updatedAt: null });
    assert.equal((await db.select().from(orgAddons).where(eq(orgAddons.organizationId, id))).length, 1);
  });

  it("charges for the clients already there", async () => {
    const { id } = await account({ clients: 14 });
    await changePlan(await read(id), want({ blocks: 1 }), opts());
    assert.equal(provider.checkouts[0].order.billedClients, 4);
  });
});

describe("changing", () => {
  it("more starts now, less waits for the end, and it can be undone", async () => {
    const { id } = await account();
    await buy(id, want({ blocks: 2 }));

    assert.deepEqual(await changePlan(await read(id), want({ blocks: 6 }), opts()), { state: "changed", later: null });
    assert.equal((await read(id)).transactionalBlocks, 6);

    const down = await changePlan(await read(id), want({ blocks: 1 }), opts());
    assert.equal(down.state, "changed");
    let org = await read(id);
    assert.equal(org.transactionalBlocks, 6, "nothing is taken away early");
    assert.equal(org.pendingOrder?.blocks, 1);

    await keepPlan(org, provider);
    org = await read(id);
    assert.equal(org.pendingOrder, null);
    assert.equal(org.transactionalBlocks, 6);

    await changePlan(org, want({ blocks: 1 }), opts());
    await applySubscription(provider.renew(org.billingSubscriptionId!), "stripe");
    org = await read(id);
    assert.equal(org.transactionalBlocks, 1);
    assert.equal(org.pendingOrder, null);
  });

  it("choosing the plan you have clears a change you had planned", async () => {
    const { id } = await account();
    await buy(id, want({ blocks: 3 }));
    await changePlan(await read(id), want({ blocks: 1 }), opts());
    await changePlan(await read(id), want({ blocks: 3 }), opts());
    assert.equal((await read(id)).pendingOrder, null);
    assert.equal(provider.calls.at(-1)?.what, "keepAsIs");
    assert.deepEqual(await changePlan(await read(id), want({ blocks: 3 }), opts()), { state: "nothing_to_change" });
  });

  it("previews what is charged today and what waits", async () => {
    const { id } = await account();
    const first = await previewChange(await read(id), want({ blocks: 4 }), provider);
    assert.deepEqual([first.today, first.cents, first.startsNow], [3_200, 3_200, true]);
    await buy(id, want({ blocks: 4 }));
    const less = await previewChange(await read(id), want({ blocks: 1 }), provider);
    assert.deepEqual([less.today, less.startsNow, less.cents], [0, false, 800]);
    assert.ok(less.laterOn);
  });

  it("news about an old subscription doesn't touch a newer one", async () => {
    const { id } = await account();
    await buy(id, want({ blocks: 2 }));
    const old = { ...[...provider.subs.values()][0], id: "sub_old", status: "ended" as const };
    assert.equal(await applySubscription(old, "stripe"), null);
    assert.equal((await read(id)).transactionalBlocks, 2);
  });
});

describe("cancelling", () => {
  it("keeps everything until the end, then Free with the clients and people they chose", async () => {
    const { id } = await account({ clients: 6, members: 4 });
    await buy(id, want({ blocks: 2 }));
    const clients = await db.select({ id: subTenants.id }).from(subTenants).innerJoin(workspaces, eq(workspaces.id, subTenants.workspaceId)).where(eq(workspaces.organizationId, id));
    const team = await db.select({ id: memberships.id, role: memberships.role }).from(memberships).where(eq(memberships.organizationId, id)).orderBy(memberships.createdAt);
    const keep = { clients: [clients[5].id, clients[4].id], members: [team[3].id] };

    const res = await changePlan(await read(id), want(), { ...opts(), keep });
    assert.ok(res.state === "changed" && res.later);
    assert.equal((await entitlementsFor(await read(id))).standing, "paid");
    assert.equal(await activeClientCount(id), 6);

    await applySubscription(provider.renew((await read(id)).billingSubscriptionId!), "stripe");
    const org = await read(id);
    assert.equal((await entitlementsFor(org)).standing, "free");
    assert.equal(org.billingSubscriptionId, null);
    assert.equal(await activeClientCount(id), 3);
    assert.equal(await activeMemberCount(id), 2);
    const paused = new Set((await db.select().from(subTenants).where(inArray(subTenants.id, clients.map((c) => c.id)))).filter((c) => c.planPausedAt).map((c) => c.id));
    assert.ok(!paused.has(clients[5].id) && !paused.has(clients[4].id), "the chosen clients stay");
    const members = await db.select().from(memberships).where(eq(memberships.organizationId, id)).orderBy(memberships.createdAt);
    assert.deepEqual(members.map((m) => m.planPausedAt === null), [true, false, false, true], "the owner and the chosen member stay");

    // Buying again brings everything back.
    await buy(id, want({ blocks: 1 }));
    assert.equal(await activeClientCount(id), 6);
    assert.equal(await activeMemberCount(id), 4);
  });
});

describe("a payment that fails", () => {
  it("changes nothing for 14 days, sends three emails, then Free limits until it is paid", async () => {
    const { id } = await account({ clients: 5 });
    await buy(id, want({ blocks: 4 }));
    const sub = [...provider.subs.values()][0];
    await applySubscription({ ...sub, status: "late" }, "stripe");
    let org = await read(id);
    const since = org.pastDueSince!;
    assert.ok(since);
    const at = (days: number) => new Date(since.getTime() + days * 86_400_000);

    assert.equal(await chaseLatePayment(org, at(0)), 1);
    assert.equal(await chaseLatePayment(await read(id), at(3)), 0, "one email however often the card is tried");
    await applySubscription({ ...sub, status: "late" }, "stripe");
    assert.equal((await read(id)).pastDueSince?.getTime(), since.getTime(), "the clock doesn't restart");
    assert.equal(await chaseLatePayment(await read(id), at(7)), 2);
    assert.equal((await entitlementsFor(await read(id))).emails, 100_000);
    await assert.rejects(changePlan(await read(id), want({ blocks: 9 }), opts()), /still owed/);

    await db.update(organizations).set({ pastDueSince: new Date(Date.now() - 15 * 86_400_000) }).where(eq(organizations.id, id));
    assert.equal(await chaseLatePayment(await read(id)), 3);
    assert.equal(await chaseLatePayment(await read(id)), 0);
    const late = await entitlementsFor(await read(id));
    assert.deepEqual([late.standing, late.emails], ["late", 3_000]);
    assert.equal(await activeClientCount(id), 3);

    await applySubscription(sub, "stripe");
    org = await read(id);
    assert.equal((await entitlementsFor(org)).emails, 100_000);
    assert.deepEqual([org.pastDueSince, org.pastDueNotices], [null, 0]);
    assert.equal(await activeClientCount(id), 5);
  });
});

describe("extra emails", () => {
  it("stop at the spending limit and are billed once when the month is over", async () => {
    const { id } = await account();
    await buy(id, want({ blocks: 1 }));
    await db.update(organizations).set({ spendingLimitCents: 400, paidSince: new Date(0) }).where(eq(organizations.id, id));
    const e = await entitlementsFor(await read(id));
    await recordSends(id, "emails", 34_999, "rootmail");
    assert.equal(await reserveSends(id, e, "emails", 1, "rootmail"), null);
    assert.equal(await reserveSends(id, e, "emails", 1, "rootmail"), "month");
    assert.equal((await usageForOrg(id)).emails, 35_000, "a refused send isn't counted");

    const next = new Date();
    next.setUTCMonth(next.getUTCMonth() + 1, 2);
    const mine = () => [...provider.charges.entries()].filter(([k]) => k.includes(id));
    await billExtraEmails(provider, new Date());
    assert.equal(mine().length, 0, "not before the month ends");
    await billExtraEmails(provider, next);
    await billExtraEmails(provider, next);
    assert.equal(mine().length, 1);
    assert.equal(mine()[0][1].cents, 400);
    assert.equal(mine()[0][1].onNextBill, true);
    assert.match(mine()[0][1].description, /10,000 extra emails/);
  });

  it("are counted from the most the plan held that month, so moving down is never charged", async () => {
    const { id } = await account();
    await buy(id, want({ blocks: 4 }));
    await recordSends(id, "emails", 90_000, "rootmail");
    await changePlan(await read(id), want({ blocks: 1 }), opts());
    await applySubscription(provider.renew((await read(id)).billingSubscriptionId!), "stripe");
    assert.equal((await read(id)).transactionalBlocks, 1);
    const [u] = await db.select().from(usageRecords).where(eq(usageRecords.organizationId, id));
    assert.deepEqual([u.period, u.emailsIncluded], [currentPeriod(), 100_000]);
    const next = new Date();
    next.setUTCMonth(next.getUTCMonth() + 1, 2);
    await billExtraEmails(provider, next);
    assert.equal([...provider.charges.keys()].filter((k) => k.includes(id)).length, 0);
  });

  it("sends arriving together can't pass the limit", async () => {
    const { id } = await account();
    const e = await entitlementsFor(await read(id));
    await recordSends(id, "marketing", 990, "rootmail");
    const results = await Promise.all(Array.from({ length: 30 }, () => reserveSends(id, e, "marketing", 1, "rootmail")));
    assert.equal(results.filter((r) => r === null).length, 10);
    assert.equal((await usageForOrg(id)).marketing, 1_000);
  });
});

describe("clients coming and going", () => {
  it("are matched to the bill once a day, and only when it changes", async () => {
    const { id, ws } = await account({ clients: 10 });
    await buy(id, want({ blocks: 1 }));
    assert.equal(await matchClients(await read(id), provider), false);
    await addClients(ws, 3);
    assert.equal(await matchClients(await read(id), provider), true);
    assert.equal((await read(id)).billedClients, 3);
    assert.equal(await matchClients(await read(id), provider), false);
  });
});
