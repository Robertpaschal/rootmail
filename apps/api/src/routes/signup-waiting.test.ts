import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, sql } from "drizzle-orm";
import { closeQueues, closeRedis, env, getSendQueue, getWebhookQueue, newId, subscribeConfirmUrl } from "@rootmail/core";
import { closeDb, contactEvents, contacts, db, messages, suppressions, verifiedRecipients } from "@rootmail/db";
import { sendWaitingConfirmations } from "../../../worker/src/waiting-signups";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// Someone signs up on a customer's page while the confirmation can't be delivered.
// They must never be added without confirming, and never be lost.
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
let list: string;
const keep = { provider: env.MAIL_PROVIDER, sandbox: env.SES_SANDBOX_MODE };
before(async () => {
  Object.assign(env, { MAIL_PROVIDER: "ses", SES_SANDBOX_MODE: "true" });
  me = await testAccount("live");
  app = await buildServer();
  await app.ready();
  list = (await me.call(app, "POST", "/v1/lists", { name: "News" })).body.id;
  assert.equal((await me.call(app, "PATCH", `/v1/lists/${list}`, { signup_enabled: true })).body.double_opt_in, true);
});
after(async () => {
  Object.assign(env, { MAIL_PROVIDER: keep.provider, SES_SANDBOX_MODE: keep.sandbox });
  for (const q of [getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  await app.close();
  await me.remove();
  await closeQueues();
  await closeRedis();
  await closeDb();
});
const signUp = (email: string) => app.inject({ method: "POST", url: "/v1/subscribe", payload: { list_id: list, email, name: "Ada" } }).then((r) => r.json());
const growth = async () => (await me.call(app, "GET", `/v1/lists/${list}/growth`)).body;
const inList = async () => (await me.call(app, "GET", `/v1/lists/${list}/contacts`)).body.total;
const mailTo = (email: string) => db.select().from(messages).where(and(eq(messages.workspaceId, me.ws), eq(messages.toEmail, email)));
const confirm = (email: string) => {
  const url = new URL(subscribeConfirmUrl({ w: me.ws, l: list, e: email }));
  return app.inject({ method: "GET", url: url.pathname + url.search });
};

it("waits, says so to the page and why to the owner, and goes out once it can", async () => {
  const said = await signUp("ada@x.example");
  assert.equal(said.state, "waitlisted");
  assert.match(said.message, /will come as soon as it can/);
  assert.deepEqual([await inList(), (await mailTo("ada@x.example")).length], [0, 0]);
  const g = await growth();
  assert.deepEqual([g.waiting.total, g.waiting.reasons[0].reason, g.waiting.people[0].email], [1, "inbox_not_confirmed", "ada@x.example"]);
  assert.equal(g.totals.subscribed_30d, 0);
  // Pressing again straight away tells them the same thing.
  assert.equal((await signUp("ada@x.example")).state, "waitlisted");

  await db.update(contactEvents).set({ occurredAt: sql`now() - interval '2 minutes'` }).where(eq(contactEvents.listId, list));
  assert.equal(await sendWaitingConfirmations({ force: true }), 0);
  await db.insert(verifiedRecipients).values({ id: newId("verifiedRecipient"), workspaceId: me.ws, email: "ada@x.example", status: "verified" });
  assert.equal(await sendWaitingConfirmations({ force: true }), 1);
  assert.equal(await sendWaitingConfirmations({ force: true }), 0);
  const [mail] = await mailTo("ada@x.example");
  assert.match(mail!.renderedText!, /\/v1\/subscribe\/confirm\?token=/);
  assert.equal((await growth()).waiting.total, 0);

  assert.match((await confirm("ada@x.example")).body, /You&#39;re subscribed|You're subscribed/);
  assert.deepEqual([await inList(), (await growth()).totals.subscribed_30d], [1, 1]);
});

it("over the daily number nobody is added without confirming", async () => {
  await db.insert(verifiedRecipients).values({ id: newId("verifiedRecipient"), workspaceId: me.ws, email: "late@x.example", status: "verified" });
  const open = env.OPEN_TRY;
  env.OPEN_TRY = "true";
  try {
    for (let i = 0; i < env.ROOTMAIL_ROUTE_DAILY_CAP; i++) await me.call(app, "POST", "/v1/messages", { to: "ada@x.example", subject: "s", html: "<p>x</p>" });
    assert.equal((await signUp("late@x.example")).state, "waitlisted");
    assert.equal((await growth()).waiting.reasons[0].reason, "daily_limit");
    assert.equal(await inList(), 1);
  } finally {
    env.OPEN_TRY = open;
  }
});

it("confirming again after opting out lifts the opt-out", async () => {
  await me.call(app, "POST", "/v1/contacts/unsubscribe", { email: "ada@x.example" });
  assert.equal((await db.select().from(suppressions).where(eq(suppressions.workspaceId, me.ws))).length, 1);
  await confirm("ada@x.example");
  assert.equal((await db.select().from(suppressions).where(eq(suppressions.workspaceId, me.ws))).length, 0);
  assert.equal((await db.select().from(contacts).where(and(eq(contacts.workspaceId, me.ws), eq(contacts.email, "ada@x.example"))))[0]!.status, "active");
});
