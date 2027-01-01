import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, getSendQueue, getWebhookQueue } from "@rootmail/core";
import { closeDb, db, sequenceEnrollments } from "@rootmail/db";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// Who can be in an audience, and who can be put in a sequence.
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
before(async () => {
  me = await testAccount("live");
  app = await buildServer();
  await app.ready();
  await me.call(app, "POST", "/v1/contacts", { email: "Ada@x.example", name: "Ada", tags: ["vip"], metadata: { plan: "pro", seats: 5, onboarded: false } });
  await me.call(app, "POST", "/v1/templates", { name: "W", slug: "welcome", subject: "Hi {{first_name}}", html: "<p>x</p>" });
});
after(async () => {
  for (const q of [getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  await app.close();
  await me.remove();
  await closeQueues();
  await closeRedis();
  await closeDb();
});
const size = async (field: string, op: string, value?: unknown) => me.call(app, "POST", "/v1/lists/preview-segment", { filter: { conditions: [{ field, op, value }] } });

it("every field takes every operator it says it does, or is refused in words", async () => {
  for (const [field, op, value, n] of [
    ["status", "contains", "act", 1], ["status", "eq", "nonsense", 0], ["stage", "contains", "sub", 1],
    ["trait:onboarded", "eq", false, 1], ["trait:seats", "eq", 5, 1], ["trait:missing", "neq", "x", 1],
    ["created_at", "after", "2020-01-31", 1], ["created_at", "before", "2020-01-31T00:00:00Z", 0], ["tag", "contains", "vip", 1],
  ] as const) {
    const res = await size(field, op, value);
    assert.deepEqual([res.status, res.body.size], [200, n], `${field} ${op} ${value}: ${JSON.stringify(res.body)}`);
  }
  assert.match((await size("created_at", "contains", "2026")).body.error.message, /Use before or after/);
  assert.match((await size("created_at", "before", "soon")).body.error.message, /isn't a date/);
  assert.equal((await size("status", "eq")).status, 400);
});

it("a sequence only takes templates that exist, and a tag trigger names its tag", async () => {
  const no = await me.call(app, "POST", "/v1/sequences", { name: "S", steps: [{ type: "send", template: "welcome" }, { type: "send", template: "tips" }] });
  assert.equal(no.status, 422);
  assert.match(no.body.error.message, /Step 2 sends "tips"/);
  assert.equal((await me.call(app, "POST", "/v1/sequences", { name: "S", trigger: { type: "contact_tagged" } })).status, 422);
  assert.equal((await me.call(app, "POST", "/v1/sequences", { name: "S", steps: [{ type: "branch", event: "opened", within_hours: 1, goto: 9 }] })).status, 422);
});

it("only somebody who joined and hasn't left can be put in a sequence", async () => {
  const seq = (await me.call(app, "POST", "/v1/sequences", { name: "S", steps: [{ type: "send", template: "welcome" }], trigger: { type: "contact_tagged", tag: "vip" } })).body;
  const enroll = (email: string) => me.call(app, "POST", `/v1/sequences/${seq.id}/enroll`, { email });
  const stranger = await enroll("stranger@x.example");
  assert.equal(stranger.status, 400);
  assert.match(stranger.body.error.message, /isn't in your audience/);

  assert.match((await enroll("ada@x.example")).body.error.message, /postal address/);
  await me.call(app, "PATCH", "/v1/organization", { postal_address: "1 Main St" });
  assert.equal((await enroll("ADA@x.example")).status, 201);

  await me.call(app, "POST", "/v1/contacts", { email: "nameless@x.example" });
  assert.match((await enroll("nameless@x.example")).body.error.message, /nothing for \{\{first_name\}\}/);

  await me.call(app, "POST", "/v1/contacts/unsubscribe", { email: "ada@x.example" });
  assert.match((await enroll("ada@x.example")).body.error.message, /unsubscribed/);
  await me.call(app, "POST", "/v1/imports/suppressions", { entries: [{ email: "gone@x.example", reason: "bounce" }] });
  await me.call(app, "POST", "/v1/contacts", { email: "gone@x.example", name: "G" });
  assert.match((await enroll("gone@x.example")).body.error.message, /do-not-send list/);
  assert.equal((await db.select().from(sequenceEnrollments).where(eq(sequenceEnrollments.sequenceId, seq.id))).length, 1);
});

it("an upsert adds to what's known, and can't bring back somebody who left", async () => {
  const merged = await me.call(app, "POST", "/v1/contacts", { email: "ada@x.example", metadata: { city: "London" }, status: "active" });
  assert.deepEqual(merged.body.metadata, { plan: "pro", seats: 5, onboarded: false, city: "London" });
  assert.equal(merged.body.status, "unsubscribed");

  await me.call(app, "POST", "/v1/contacts", { email: "new@x.example", status: "unsubscribed" });
  const why = async (email: string) => (await me.call(app, "GET", `/v1/suppressions/check?email=${email}`)).body;
  assert.deepEqual(await why("new@x.example"), { email: "new@x.example", suppressed: true, reason: "unsubscribe", blocks: ["marketing"] });
  assert.deepEqual(await why("gone@x.example"), { email: "gone@x.example", suppressed: true, reason: "bounce", blocks: ["marketing", "transactional"] });
  assert.deepEqual(await why("GONE@x.example"), { email: "GONE@x.example", suppressed: true, reason: "bounce", blocks: ["marketing", "transactional"] });
  assert.deepEqual(await why("fine@x.example"), { email: "fine@x.example", suppressed: false, reason: null, blocks: [] });
});
