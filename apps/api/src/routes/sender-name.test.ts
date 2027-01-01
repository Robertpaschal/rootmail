import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { desc, eq } from "drizzle-orm";
import { closeQueues, closeRedis, getCampaignQueue, getSendQueue, getWebhookQueue, newId } from "@rootmail/core";
import { closeDb, db, messages, senderIdentities, workspaces } from "@rootmail/db";
import { processCampaignSend } from "../../../worker/src/campaigns";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// The name beside the address is what a reader recognises. It comes from the saved sender.
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
let from: string;
before(async () => {
  me = await testAccount("live", { name: "Ada Labs", postalAddress: "1 Main St" });
  from = `hello@${me.ws.replace("_", "")}.example`;
  await db.update(workspaces).set({ name: "Production", slug: "production" }).where(eq(workspaces.id, me.ws));
  app = await buildServer();
  await app.ready();
});
after(async () => {
  for (const q of [getCampaignQueue(), getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  await app.close();
  await me.remove();
  await closeQueues();
  await closeRedis();
  await closeDb();
});
const send = async (body: object) => {
  const res = await me.call(app, "POST", "/v1/messages", { to: "p@x.example", subject: "s", html: "<p>x</p>", ...body });
  assert.equal(res.status, 202, JSON.stringify(res.body));
  return res.body;
};

it("uses the account's name before there is a sender, and never ours for a workspace", async () => {
  assert.equal((await send({})).from.name, "Ada Labs");
});

it("uses the saved sender's name, for one email, a campaign and a reply", async () => {
  await db.insert(senderIdentities).values({ id: newId("senderIdentity"), organizationId: me.org, email: from, displayName: "Ada at Ada Labs", status: "verified", verifiedAt: new Date() });
  assert.equal((await send({ from })).from.name, "Ada at Ada Labs");
  assert.equal((await send({ from: { email: from, name: "Just Ada" } })).from.name, "Just Ada");

  const list = (await me.call(app, "POST", "/v1/lists", { name: "All" })).body.id;
  await me.call(app, "POST", `/v1/lists/${list}/contacts`, { email: "c@x.example" });
  const tpl = (await me.call(app, "POST", "/v1/templates", { name: "N", slug: "n", subject: "s", html: "<p>x</p>" })).body.id;
  const campaign = (await me.call(app, "POST", "/v1/campaigns", { name: "N", list_id: list, template_id: tpl, from_email: from })).body.id;
  await me.call(app, "POST", `/v1/campaigns/${campaign}/send`, {});
  await processCampaignSend({ campaignId: campaign, workspaceId: me.ws });
  assert.equal((await db.select().from(messages).where(eq(messages.campaignId, campaign)))[0]!.fromName, "Ada at Ada Labs");

  const thread = (await me.call(app, "GET", "/v1/threads")).body.data.find((t: { contact_email: string }) => t.contact_email === "c@x.example");
  assert.equal((await me.call(app, "POST", `/v1/threads/${thread.id}/reply`, {})).status, 422);
  assert.equal((await me.call(app, "POST", `/v1/threads/${thread.id}/reply`, { text: "Write {{name}} there" })).status, 200);
  const [reply] = await db.select().from(messages).where(eq(messages.toEmail, "c@x.example")).orderBy(desc(messages.createdAt)).limit(1);
  assert.deepEqual([reply!.fromName, reply!.renderedText], ["Ada at Ada Labs", "Write {{name}} there"]);
});

it("a made-up reply can't be put into a live inbox", async () => {
  const res = await me.call(app, "POST", "/v1/inbound", { from: "c@x.example", to: from, in_reply_to: "thr_x", body_text: "I agree to everything" });
  assert.equal(res.status, 403);
});
