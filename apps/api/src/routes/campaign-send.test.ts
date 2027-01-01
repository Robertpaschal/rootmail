import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, getCampaignQueue, getSendQueue, getWebhookQueue } from "@rootmail/core";
import { campaigns, closeDb, db, messages } from "@rootmail/db";
import { processCampaignSend } from "../../../worker/src/campaigns";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// Pressing Send: refused while it can't go out, moved when it's given a new time, stopped when it's cancelled.
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
let list: string;
let template: string;
before(async () => {
  me = await testAccount("live");
  app = await buildServer();
  await app.ready();
  list = (await me.call(app, "POST", "/v1/lists", { name: "All" })).body.id;
  await me.call(app, "POST", "/v1/imports/contacts", { permission_confirmed: true, list_id: list, entries: [{ email: "ada@x.example", name: "Ada" }] });
  template = (await me.call(app, "POST", "/v1/templates", { name: "News", slug: "news", type: "marketing", subject: "News", html: "<p>Hi</p>" })).body.id;
});
after(async () => {
  for (const q of [getCampaignQueue(), getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  await app.close();
  await me.remove();
  await closeQueues();
  await closeRedis();
  await closeDb();
});
const draft = async () => (await me.call(app, "POST", "/v1/campaigns", { name: "News", list_id: list, template_id: template })).body.id as string;
const send = (id: string, scheduled_at?: string) => me.call(app, "POST", `/v1/campaigns/${id}/send`, scheduled_at ? { scheduled_at } : {});
const state = async (id: string) => (await me.call(app, "GET", `/v1/campaigns/${id}`)).body;
const reached = async (id: string) => (await db.select().from(messages).where(eq(messages.campaignId, id))).length;
const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

it("is refused without a postal address, and is still a draft afterwards", async () => {
  const id = await draft();
  const no = await send(id);
  assert.equal(no.status, 400);
  assert.match(no.body.error.message, /postal address.*Settings → Sending/s);
  assert.equal(no.body.error.details.missing, "postal_address");
  assert.equal((await state(id)).status, "draft");

  assert.equal((await me.call(app, "PATCH", "/v1/organization", { postal_address: "1 Main St, London" })).status, 200);
  assert.equal((await send(id)).body.status, "sending");
});

it("refuses a time that has passed", async () => {
  const id = await draft();
  const no = await send(id, "2026-03-01T15:00:00Z");
  assert.equal(no.status, 400);
  assert.match(no.body.error.message, /already passed/);
  assert.equal((await state(id)).status, "draft");
});

it("moves when it's scheduled again", async () => {
  const id = await draft();
  await send(id, inHours(1));
  const later = await send(id, inHours(5));
  assert.equal(later.body.status, "scheduled");
  const job = await getCampaignQueue().getJob(id);
  assert.ok(Math.abs(job!.timestamp + job!.opts.delay! - Date.parse(later.body.scheduled_at)) < 5_000);

  // Even a job left over from the first time doesn't send it early.
  await processCampaignSend({ campaignId: id, workspaceId: me.ws });
  assert.deepEqual([(await state(id)).status, await reached(id)], ["scheduled", 0]);
  await db.update(campaigns).set({ scheduledAt: new Date() }).where(eq(campaigns.id, id));
  await processCampaignSend({ campaignId: id, workspaceId: me.ws });
  assert.deepEqual([(await state(id)).status, await reached(id)], ["sent", 1]);
});

it("cancelled before it starts it can go again; stopped part-way it can't", async () => {
  const id = await draft();
  await send(id, inHours(1));
  assert.equal((await me.call(app, "POST", `/v1/campaigns/${id}/cancel`)).status, 200);
  assert.equal(await getCampaignQueue().getJob(id), undefined);
  assert.deepEqual([(await state(id)).status, (await state(id)).scheduled_at], ["cancelled", null]);
  assert.equal((await send(id)).body.status, "sending");
  await me.call(app, "POST", `/v1/campaigns/${id}/cancel`);
  const again = await send(id);
  assert.equal(again.status, 409);
});

it("names a gap before anyone gets it, and a fallback in the template closes it", async () => {
  await me.call(app, "POST", "/v1/contacts", { email: "ada@x.example", metadata: { city: "" } });
  const tpl = (await me.call(app, "POST", "/v1/templates", { name: "City", slug: "city", type: "marketing", subject: "Welcome to {{city}}, {{first_name}}!", html: '<p>Hi</p><a href="{{unsubscribe_url}}">x</a>' })).body.id;
  const id = (await me.call(app, "POST", "/v1/campaigns", { name: "City", list_id: list, template_id: tpl })).body.id;
  assert.deepEqual((await me.call(app, "GET", `/v1/campaigns/${id}/preview`)).body.data[0].missing, ["city"]);
  const no = await send(id);
  assert.equal(no.status, 400);
  assert.match(no.body.error.message, /^Nobody in this audience has anything for \{\{city\}\}/);
  assert.deepEqual(no.body.error.details.missing, [{ placeholder: "city", people: 1 }]);
  assert.equal((await state(id)).status, "draft");
  await me.call(app, "PATCH", `/v1/templates/${tpl}`, { subject: "Welcome to {{#if city}}{{city}}{{else}}town{{/if}}, {{first_name}}!" });
  assert.equal((await me.call(app, "GET", `/v1/campaigns/${id}/preview`)).body.data[0].subject, "Welcome to town, Ada!");
  assert.equal((await send(id)).body.status, "sending");
});

it("a single email is refused for the same gap, and an empty string is an answer", async () => {
  const email = (variables: object) => me.call(app, "POST", "/v1/messages", { to: "stranger@x.example", subject: "Welcome to {{city}}", html: "<p>Hi</p>", variables });
  const no = await email({});
  assert.equal(no.status, 422);
  assert.deepEqual(no.body.error.details.missing, ["city"]);
  assert.equal((await email({ city: "" })).status, 202);
});

it("a template that could never be sent isn't saved", async () => {
  const no = await me.call(app, "POST", "/v1/templates", { name: "Bad", slug: "bad", subject: "s", html: "{{#if a}}x" });
  assert.equal(no.status, 422);
  assert.match(no.body.error.message, /isn't finished/);
  assert.equal((await me.call(app, "PATCH", `/v1/templates/${template}`, { html: "{{oops" })).status, 422);
});
