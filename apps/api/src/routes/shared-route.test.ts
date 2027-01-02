import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, getCampaignQueue, getSendQueue, getWebhookQueue, newId } from "@rootmail/core";
import { campaigns, closeDb, db, entitlementsForId, messages, recordSends, releaseSends, reserveSends, rootmailRouteHours, sharedRouteUsed, suppressions, usageForOrg, verifiedRecipients } from "@rootmail/db";
import { processCampaignSend } from "../../../worker/src/campaigns";
import { checkSendCapacity } from "../../../worker/src/capacity";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// Amazon holds Rootmail's own setup at 200 emails in any 24 hours. Each account
// gets 25 a day of it, both kinds together, and everyone together stops at 150.
const prev = { provider: env.MAIL_PROVIDER, sandbox: env.SES_SANDBOX_MODE, open: env.OPEN_TRY };
const EACH = env.ROOTMAIL_ROUTE_DAILY_CAP;
const ALL = env.ROOTMAIL_ROUTE_SHARED_CAP;
const HOUR = 3_600_000;
type Account = Awaited<ReturnType<typeof testAccount>>;
let app: Awaited<ReturnType<typeof buildServer>>;
const made: Account[] = [];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const account = async (org: Parameters<typeof testAccount>[1] = {}) => {
  const me = await testAccount("live", { postalAddress: "1 Main St, London", ...org });
  made.push(me);
  for (const i of range(EACH + 2)) await db.insert(verifiedRecipients).values({ id: newId("verifiedRecipient"), workspaceId: me.ws, email: `p${i}@x.example`, status: "verified" });
  await me.call(app, "POST", "/v1/imports/contacts", { permission_confirmed: true, entries: [{ email: "p0@x.example" }] });
  return me;
};
const everyone = (sent: number, hoursAgo = 1) =>
  db.insert(rootmailRouteHours).values({ hour: new Date(Math.floor(Date.now() / HOUR) * HOUR - hoursAgo * HOUR), sent });
const shared = async (me: Account) => sharedRouteUsed((await usageForOrg(me.org)).routeHours);
const send = (me: Account, type = "transactional") => me.call(app, "POST", "/v1/messages", { to: "p0@x.example", type, subject: "s", html: "<p>x</p>" });
const reserve = async (me: Account, n = 1) => reserveSends(me.org, (await entitlementsForId(me.org))!.entitlements, "emails", n, "rootmail");

async function campaign(me: Account, people: number) {
  const list = (await me.call(app, "POST", "/v1/lists", { name: `L${people}` })).body.id;
  const grow = (from: number, to: number) =>
    me.call(app, "POST", "/v1/imports/contacts", { permission_confirmed: true, list_id: list, entries: range(to - from).map((i) => ({ email: `p${from + i}@x.example` })) });
  await grow(0, people);
  const template_id = (await me.call(app, "POST", "/v1/templates", { name: "News", slug: `news-${people}`, type: "marketing", subject: "News", html: "<p>Hi</p>" })).body.id;
  const id = (await me.call(app, "POST", "/v1/campaigns", { name: "News", list_id: list, template_id })).body.id as string;
  const press = (body = {}) => me.call(app, "POST", `/v1/campaigns/${id}/send`, body);
  const run = () => processCampaignSend({ campaignId: id, workspaceId: me.ws });
  const row = async () => (await db.select().from(campaigns).where(eq(campaigns.id, id)))[0]!;
  const sent = async () => (await db.select().from(messages).where(eq(messages.campaignId, id))).length;
  return { press, run, row, sent, grow };
}

before(async () => {
  Object.assign(env, { MAIL_PROVIDER: "ses", SES_SANDBOX_MODE: "true", OPEN_TRY: "true" });
  app = await buildServer();
  await app.ready();
});
beforeEach(() => db.delete(rootmailRouteHours));
after(async () => {
  for (const q of [getCampaignQueue(), getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  for (const me of made) await me.remove();
  await db.delete(rootmailRouteHours);
  await app.close();
  Object.assign(env, { MAIL_PROVIDER: prev.provider, SES_SANDBOX_MODE: prev.sandbox, OPEN_TRY: prev.open });
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("one account", () => {
  for (const isBeta of [false, true]) {
    it(`${isBeta ? "a tester" : "a new account"} gets ${EACH} a day, both kinds together`, async () => {
      const me = await account({ isBeta });
      for (const i of range(EACH)) {
        const r = await send(me, i % 2 ? "marketing" : "transactional");
        assert.ok(r.status < 300, `${i}: ${JSON.stringify(r.body)}`);
      }
      for (const type of ["transactional", "marketing"]) {
        const full = await send(me, type);
        assert.equal(full.status, 402);
        assert.match(full.body.error.message, new RegExp(`the ${EACH} emails a day Rootmail's setup takes for now.*Connect your own email provider`));
        assert.deepEqual([full.body.error.details.used, full.body.error.details.allowed], [EACH, EACH]);
        assert.equal((await checkSendCapacity(me.org, type, "rootmail")).ok, false, "a sequence step waits too");
      }
      const { limits, usage } = (await me.call(app, "GET", "/v1/billing")).body;
      assert.deepEqual([limits.rootmail_per_day, usage.rootmail_today], [EACH, EACH]);
    });
  }

  it("can't slip past by sending both kinds at once", async () => {
    const me = await account();
    const e = (await entitlementsForId(me.org))!.entitlements;
    const all = await Promise.all(range(60).map((i) => reserveSends(me.org, e, i % 2 ? "marketing" : "emails", 1, "rootmail")));
    assert.equal(all.filter((r) => r === null).length, EACH);
    const u = await usageForOrg(me.org);
    assert.equal(u.emails + u.marketing, EACH, "a refused send isn't counted in the month either");
  });
});

describe("everyone together", () => {
  it(`stops at ${ALL} over any 24 hours, however many send at once`, async () => {
    const all = await Promise.all(range(8).map(() => account()));
    await db.delete(rootmailRouteHours);
    const results = await Promise.all(all.flatMap((me) => range(EACH).map(() => reserve(me))));
    assert.equal(results.filter((r) => r === null).length, ALL);
    assert.ok(results.every((r) => r === null || r === "rootmail_shared"));
    assert.equal(await shared(all[0]!), ALL);
  });

  it("says so, and when there is room again", async () => {
    const me = await account();
    await everyone(ALL, 20);
    const full = await send(me);
    assert.equal(full.status, 402);
    assert.match(full.body.error.message, /150 emails in any 24 hours from everyone together for now.*There's room again at \d\d:00 UTC\. Connect your own email provider/);
    assert.equal(full.body.error.details.limit, "rootmail_setup_shared");
    const wait = Date.parse(full.body.error.details.resets_at) - Date.now();
    assert.ok(wait > 3 * HOUR && wait <= 5 * HOUR, `${wait / HOUR} hours`);
  });

  it("counts any 24 hours, so yesterday evening's mail still counts after midnight", async () => {
    const me = await account();
    await everyone(ALL, 23);
    assert.equal(await reserve(me), "rootmail_shared");
    await db.delete(rootmailRouteHours);
    await everyone(ALL, 26);
    assert.equal(await reserve(me), null);
  });

  it("gives room back when a send never happened", async () => {
    const me = await account();
    await everyone(ALL - 1);
    assert.equal(await reserve(me), null);
    assert.equal(await reserve(me), "rootmail_shared");
    await releaseSends(me.org, "emails", 1, "rootmail");
    assert.equal(await reserve(me), null);
  });

  it("leaves our own mail and mail through an own provider out of it", async () => {
    const [us, them] = [await account({ isInternal: true }), await account()];
    await everyone(ALL);
    assert.equal(await reserve(us, 40), null);
    await recordSends(them.org, "emails", 500, "own");
    assert.equal(await shared(us), ALL);
  });

  it("is not counted at all once Amazon stops holding us", async () => {
    const me = await account();
    env.SES_SANDBOX_MODE = "false";
    try {
      assert.equal(await reserve(me, 100), null);
      assert.equal(await shared(me), 0);
    } finally {
      env.SES_SANDBOX_MODE = "true";
    }
  });
});

describe("a campaign through Rootmail's setup", () => {
  it("is counted once, and gives back who it couldn't write to", async () => {
    const me = await account();
    const c = await campaign(me, 10);
    await db.insert(suppressions).values({ id: newId("suppression"), workspaceId: me.ws, email: "p3@x.example", reason: "manual" });
    assert.equal((await c.press()).status, 200);
    assert.equal(await c.run(), undefined);
    assert.equal((await c.row()).status, "sent");
    assert.equal((await usageForOrg(me.org)).marketingRootmailToday, 9);
    assert.equal(await shared(me), 9);
  });

  it("is refused whole when it doesn't fit", async () => {
    const me = await account();
    const c = await campaign(me, EACH + 1);
    const r = await c.press();
    assert.equal(r.status, 402);
    assert.match(r.body.error.message, /would send 26 emails through Rootmail's setup, and you have 25 left today.*send to fewer people\. Connect/);
    await everyone(ALL - 5);
    const small = await campaign(me, 6);
    assert.match((await small.press()).body.error.message, /isn't room for these 6 yet\. Nothing was sent/);
  });

  it("waits, all of it, when the room went to others before it started", async () => {
    const me = await account();
    const c = await campaign(me, 10);
    await c.press();
    await everyone(ALL - 5, 10);
    const until = await c.run();
    assert.ok(until instanceof Date && until.getTime() > Date.now());
    const row = await c.row();
    assert.deepEqual([row.status, row.scheduledAt?.getTime(), await c.sent()], ["scheduled", until.getTime(), 0]);
    await db.delete(rootmailRouteHours);
    await db.update(campaigns).set({ scheduledAt: new Date() }).where(eq(campaigns.id, row.id));
    await c.run();
    assert.deepEqual([(await c.row()).status, await c.sent()], ["sent", 10]);
  });

  it("goes back to a draft when the audience outgrew a whole day", async () => {
    const me = await account();
    const c = await campaign(me, 10);
    await c.press({ scheduled_at: new Date(Date.now() + 2 * HOUR).toISOString() });
    await c.grow(10, EACH + 2);
    await db.update(campaigns).set({ scheduledAt: new Date() }).where(eq(campaigns.id, (await c.row()).id));
    assert.equal(await c.run(), undefined);
    assert.deepEqual([(await c.row()).status, await c.sent()], ["draft", 0]);
  });
});
