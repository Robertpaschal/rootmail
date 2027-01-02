import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, getCampaignQueue, getSendQueue, getWebhookQueue, newId } from "@rootmail/core";
import { closeDb, db, messages, orgSendingProviders, senderIdentities, threadMessages, threads, verifiedRecipients } from "@rootmail/db";
import { processCampaignSend } from "../../../worker/src/campaigns";
import { checkSendCapacity } from "../../../worker/src/capacity";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// The small daily number and the rule about confirmed inboxes belong to
// Rootmail's own setup while Amazon holds it back. They must never reach mail
// that leaves through the account's own provider, by any way of sending.
const prev = { provider: env.MAIL_PROVIDER, sandbox: env.SES_SANDBOX_MODE, open: env.OPEN_TRY, enabled: env.BYO_PROVIDER_ENABLED, byo: env.BYO_OPEN, key: env.PROVIDER_CREDENTIALS_KEY };
const MORE = env.ROOTMAIL_ROUTE_DAILY_CAP + 3; // past our daily number
let app: Awaited<ReturnType<typeof buildServer>>;

before(async () => {
  Object.assign(env, { MAIL_PROVIDER: "ses", SES_SANDBOX_MODE: "true", OPEN_TRY: "true", BYO_PROVIDER_ENABLED: "true", BYO_OPEN: "true", PROVIDER_CREDENTIALS_KEY: "test-provider-credentials-key-0123456789" });
  app = await buildServer();
  await app.ready();
});
after(async () => {
  for (const q of [getCampaignQueue(), getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  await app.close();
  Object.assign(env, { MAIL_PROVIDER: prev.provider, SES_SANDBOX_MODE: prev.sandbox, OPEN_TRY: prev.open, BYO_PROVIDER_ENABLED: prev.enabled, BYO_OPEN: prev.byo, PROVIDER_CREDENTIALS_KEY: prev.key });
  await closeQueues();
  await closeRedis();
  await closeDb();
});

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

for (const provider of ["ses", "mailgun", "smtp"] as const) {
  for (const isBeta of [false, true]) {
    describe(`${isBeta ? "a tester" : "a new account"} on their own ${provider}`, () => {
      const OWN = "hello@theirs.example";
      let me: Awaited<ReturnType<typeof testAccount>>;
      let ours: string;
      const post = (from: string, to: string) => me.call(app, "POST", "/v1/messages", { to, from, subject: "s", html: "<p>x</p>" });

      before(async () => {
        me = await testAccount("live", { isBeta, postalAddress: "1 Main St, London" });
        ours = `me@${me.org.replace(/_/g, "-")}.example`;
        await db.insert(orgSendingProviders).values({
          id: `osp_${me.org}`, organizationId: me.org, provider, credentials: "x", status: "active",
          webhookToken: me.org, sendingDomains: ["theirs.example"], accountKey: `${provider}:test`,
        });
        await db.insert(senderIdentities).values({ id: newId("senderIdentity"), organizationId: me.org, email: ours, status: "verified", sendsThrough: "rootmail" });
      });
      after(() => me.remove());

      it("sends one at a time to anyone, past our daily number", async () => {
        for (const i of range(MORE)) {
          const r = await post(OWN, `stranger${i}@x.example`);
          assert.ok(r.status < 300, `${i}: ${JSON.stringify(r.body)}`);
        }
      });

      it("sends a campaign to more people than our setup takes in a day", async () => {
        const list = (await me.call(app, "POST", "/v1/lists", { name: "All" })).body.id;
        await me.call(app, "POST", "/v1/imports/contacts", { permission_confirmed: true, list_id: list, entries: range(MORE).map((i) => ({ email: `p${i}@x.example` })) });
        const template_id = (await me.call(app, "POST", "/v1/templates", { name: "News", slug: "news", type: "marketing", subject: "News", html: "<p>Hi</p>" })).body.id;
        const id = (await me.call(app, "POST", "/v1/campaigns", { name: "News", list_id: list, template_id, from_email: OWN })).body.id;
        const r = await me.call(app, "POST", `/v1/campaigns/${id}/send`, {});
        assert.equal(r.status, 200, JSON.stringify(r.body));
        await processCampaignSend({ campaignId: id, workspaceId: me.ws });
        assert.equal((await db.select().from(messages).where(eq(messages.campaignId, id))).length, MORE);
      });

      it("lets a sequence step go", async () => {
        for (const type of ["transactional", "marketing"]) assert.equal((await checkSendCapacity(me.org, type, "own")).ok, true, type);
      });

      it("answers somebody who never confirmed an inbox", async () => {
        const id = newId("thread");
        await db.insert(threads).values({ id, workspaceId: me.ws, contactEmail: "writer@x.example", subject: "Hi" });
        await db.insert(threadMessages).values({ id: newId("threadMessage"), threadId: id, direction: "outbound", fromEmail: OWN, toEmail: "writer@x.example", bodyText: "Hi" });
        const r = await me.call(app, "POST", `/v1/threads/${id}/reply`, { text: "Hello" });
        assert.ok(r.status < 300, JSON.stringify(r.body));
      });

      it("keeps the number and the rule for what goes through our setup, and says whose they are", async () => {
        assert.match((await post(ours, "stranger@x.example")).body.error.message, /Rootmail's setup only sends to inboxes you've confirmed/);
        await db.insert(verifiedRecipients).values({ id: newId("verifiedRecipient"), workspaceId: me.ws, email: "friend@x.example", status: "verified" });
        const cap = env.ROOTMAIL_ROUTE_DAILY_CAP;
        for (const i of range(cap)) assert.ok((await post(ours, "friend@x.example")).status < 300, `ours ${i}`);
        const full = await post(ours, "friend@x.example");
        assert.equal(full.status, 402);
        assert.match(full.body.error.message, /Rootmail's setup takes for now.*Mail from your own provider doesn't/);
        assert.ok((await post(OWN, "another@x.example")).status < 300, "and their own carries on");
      });

      it("the dashboard is told the plan's limit, not ours", async () => {
        const limits = (await me.call(app, "GET", "/v1/billing")).body.limits;
        // Only a plain mail server has a day of its own: it reports no bounces.
        assert.deepEqual([limits.emails_per_day, limits.daily_reason], provider === "smtp" ? [500, "own_smtp"] : [null, null]);
        assert.equal(limits.rootmail_per_day, env.ROOTMAIL_ROUTE_DAILY_CAP);
        assert.equal((await me.call(app, "GET", "/v1/testing/recipients")).body.required, false);
      });
    });
  }
}
