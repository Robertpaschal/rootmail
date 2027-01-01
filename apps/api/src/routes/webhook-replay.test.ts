import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, getRedis, getWebhookQueue, WEBHOOK_DISABLE_THRESHOLD, webhookSignature } from "@rootmail/core";
import { closeDb, db, messages, webhookEndpoints } from "@rootmail/db";
import { processWebhookJob } from "../../../worker/src/webhooks";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// A customer's receiver, and what they can do about a delivery: read it, send it again, send a test.
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
let other: Awaited<ReturnType<typeof testAccount>>;
let receiver: Server;
let answer = 200;
const got: { body: string; signature: string; event: string }[] = [];
const allowed = env.WEBHOOK_ALLOW_LOCAL;
let endpoint: { id: string; secret: string };
const job = (name: string, data: object, attemptsMade = 0, attempts = 6) => ({ name, data, attemptsMade, opts: { attempts } }) as never;

before(async () => {
  env.WEBHOOK_ALLOW_LOCAL = true;
  receiver = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    got.push({ body, signature: String(req.headers["rootmail-signature"]), event: String(req.headers["rootmail-event"]) });
    res.statusCode = answer;
    res.end();
  });
  await new Promise<void>((r) => receiver.listen(0, "127.0.0.1", r));
  [me, other] = [await testAccount(), await testAccount()];
  app = await buildServer();
  await app.ready();
  const made = await me.call(app, "POST", "/v1/webhook-endpoints", { url: `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/hook`, events: ["message.delivered"] });
  assert.equal(made.status, 201, JSON.stringify(made.body));
  endpoint = made.body;
});
after(async () => {
  env.WEBHOOK_ALLOW_LOCAL = allowed;
  await app.close();
  await me.remove();
  await other.remove();
  await getWebhookQueue().obliterate({ force: true });
  await closeQueues();
  await closeRedis();
  await closeDb();
  receiver.close();
});

it("sends a signed test event now and answers what the receiver said", async () => {
  const { status, body } = await me.call(app, "POST", `/v1/webhook-endpoints/${endpoint.id}/test`);
  assert.equal(status, 200);
  assert.deepEqual([body.event, body.status, body.response_status], ["webhook.test", "success", 200]);
  const hit = got.at(-1)!;
  assert.deepEqual(JSON.parse(hit.body), body.payload);
  const t = Number(hit.signature.match(/^t=(\d+),/)![1]);
  assert.equal(hit.signature, webhookSignature(hit.body, endpoint.secret, t));
});

it("replays a failed delivery with the same event id, and logs the new one", async () => {
  await db.insert(messages).values({ id: `msg_${me.ws}`, workspaceId: me.ws, toEmail: "p@x.example", fromEmail: "a@x.example", subject: "s", tags: ["onboarding"], metadata: { order: 7 } });
  await processWebhookJob(job("event", { workspaceId: me.ws, subTenantId: null, event: "message.delivered", eventId: "evt_one", data: { id: `msg_${me.ws}` } }));
  const [queued] = (await getWebhookQueue().getJobs(["waiting"])).filter((j) => j.name === "deliver");
  answer = 503;
  await assert.rejects(processWebhookJob(job("deliver", queued!.data)), /HTTP 503/);
  answer = 200;
  const [failed] = (await me.call(app, "GET", `/v1/webhook-endpoints/${endpoint.id}/deliveries`)).body.data;
  assert.deepEqual([failed.status, failed.event_id, failed.can_replay], ["failed", "evt_one", true]);
  // The sender's own labels come along.
  assert.deepEqual(failed.payload.data, { id: `msg_${me.ws}`, tags: ["onboarding"], metadata: { order: 7 } });

  const again = await me.call(app, "POST", `/v1/webhook-endpoints/${endpoint.id}/deliveries/${failed.id}/replay`);
  assert.equal(again.status, 200);
  assert.notEqual(again.body.id, failed.id);
  assert.deepEqual([again.body.status, again.body.event_id], ["success", "evt_one"]);
  assert.equal(got.at(-1)!.body, got.at(-2)!.body);
  assert.equal(got.at(-1)!.event, "message.delivered");

  await getRedis().del(`webhook:body:${failed.id}`);
  const late = await me.call(app, "POST", `/v1/webhook-endpoints/${endpoint.id}/deliveries/${failed.id}/replay`);
  assert.equal(late.status, 400);
  assert.match(late.body.error.message, /7 days/);
});

it("keeps one account's deliveries from another", async () => {
  const [mine] = (await me.call(app, "GET", `/v1/webhook-endpoints/${endpoint.id}/deliveries`)).body.data;
  assert.equal((await other.call(app, "POST", `/v1/webhook-endpoints/${endpoint.id}/deliveries/${mine.id}/replay`)).status, 404);
  assert.equal((await other.call(app, "POST", `/v1/webhook-endpoints/${endpoint.id}/test`)).status, 404);
});

it("turns an endpoint off after ten events in a row fail, even when they fail together", async () => {
  answer = 500;
  const data = { endpointId: endpoint.id, event: "message.delivered", body: "{}" };
  const fail = () => processWebhookJob(job("deliver", data, 5));
  await Promise.all(Array.from({ length: WEBHOOK_DISABLE_THRESHOLD - 1 }, fail));
  const state = async () => (await db.select().from(webhookEndpoints).where(eq(webhookEndpoints.id, endpoint.id)))[0]!;
  assert.deepEqual([(await state()).status, (await state()).consecutiveFailures], ["active", 9]);
  await fail();
  assert.deepEqual([(await state()).status, (await state()).disabledAt !== null], ["disabled", true]);
  // A test still goes out, so they can see it work before turning it back on.
  answer = 200;
  assert.equal((await me.call(app, "POST", `/v1/webhook-endpoints/${endpoint.id}/test`)).body.status, "success");
});
