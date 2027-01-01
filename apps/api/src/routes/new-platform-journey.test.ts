import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, describe, it, mock } from "node:test";
import { Worker } from "bullmq";
import { eq } from "drizzle-orm";
import { BULL_PREFIX, closeQueues, closeRedis, createRedis, env, SEND_QUEUE, type SendJobData } from "@rootmail/core";
import { awsAssume } from "@rootmail/core/aws-assume";
import { sesTenantName } from "@rootmail/core/own-ses";
import { closeDb, db, organizations, users } from "@rootmail/db";
import { buildServer } from "../server";
import { createAuthToken } from "../lib/auth-tokens";
import { FakeAws } from "../test-support/fake-aws";
import { processOwnAccountSweep } from "../../../worker/src/own-accounts";
import { processSend } from "../../../worker/src/pipeline";

// A company that has never heard of us, from signing up to answering a reply.
// Everything goes over HTTP the way it will for them; only Amazon is stood in for.
const stamp = Date.now();
const email = `founder-${stamp}@newplatform.example`;
const OUR_TOPIC = "arn:aws:sns:us-east-1:130299713609:rootmail-inbound";
const keep = {
  enabled: env.BYO_PROVIDER_ENABLED, open: env.BYO_OPEN, key: env.PROVIDER_CREDENTIALS_KEY, assumer: env.BYO_ASSUMER_ROLE_ARN,
  base: env.BYO_WEBHOOK_BASE_URL, inbound: env.INBOUND_DOMAIN, invite: env.BETA_INVITE_REQUIRED, topics: env.SES_SNS_TOPIC_ARNS,
};
const aws = new FakeAws();
let worker: Worker | undefined;
let app: Awaited<ReturnType<typeof buildServer>>;
let base: string;
let session: string;
let key: string;
let client: string;
let orgId: string | undefined;

async function call(method: string, path: string, body?: unknown, token = session, headers: Record<string, string> = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await res.json().catch(() => ({}))) as any;
  return { status: res.status, body: json };
}
async function until<T>(what: string, get: () => Promise<T | false | null | undefined>): Promise<T> {
  for (let i = 0; i < 100; i++) {
    const got = await get();
    if (got) return got;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`timed out waiting for ${what}`);
}
const settled = (id: string, status: string) =>
  until(`${id} to be ${status}`, async () => {
    const { body } = await call("GET", `/v1/messages/${id}`, undefined, key);
    return body.status === status ? body : null;
  });

before(async () => {
  Object.assign(env, {
    BYO_PROVIDER_ENABLED: "true", BYO_OPEN: "true", PROVIDER_CREDENTIALS_KEY: "test-provider-credentials-key-0123456789",
    BYO_ASSUMER_ROLE_ARN: "arn:aws:iam::130299713609:role/rootmail-byo-assumer", INBOUND_DOMAIN: "reply.rootmail.test",
    BETA_INVITE_REQUIRED: undefined, SES_SNS_TOPIC_ARNS: OUR_TOPIC,
  });
  aws.install();
  mock.method(awsAssume, "assumeTenantRole", async () => ({ accessKeyId: "ASIA", secretAccessKey: "s", sessionToken: "t", expiration: new Date(Date.now() + 900_000) }));
  app = await buildServer();
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  env.BYO_WEBHOOK_BASE_URL = base;
  aws.post = (url, message) => fetch(url, { method: "POST", headers: { "content-type": "text/plain; charset=UTF-8" }, body: JSON.stringify(message) });
  worker = new Worker<SendJobData>(SEND_QUEUE, (job) => processSend(job.data), { connection: createRedis() as never, prefix: BULL_PREFIX });
});

after(async () => {
  await worker?.close(true);
  await app?.close();
  mock.restoreAll();
  if (orgId) await db.delete(organizations).where(eq(organizations.id, orgId));
  await db.delete(users).where(eq(users.email, email));
  Object.assign(env, {
    BYO_PROVIDER_ENABLED: keep.enabled, BYO_OPEN: keep.open, PROVIDER_CREDENTIALS_KEY: keep.key, BYO_ASSUMER_ROLE_ARN: keep.assumer,
    BYO_WEBHOOK_BASE_URL: keep.base, INBOUND_DOMAIN: keep.inbound, BETA_INVITE_REQUIRED: keep.invite, SES_SNS_TOPIC_ARNS: keep.topics,
  });
  await closeQueues();
  await closeRedis();
  await closeDb();
  // The worker's own blocking connection closes a moment later.
  setTimeout(() => process.exit(), 500).unref();
});

describe("a new platform", () => {
  it("signs up and confirms its address", async () => {
    const made = await call("POST", "/v1/auth/signup", { email, password: "a-long-enough-password-1", name: "Founder", organization_name: "New Platform" }, "");
    assert.equal(made.status, 201, JSON.stringify(made.body));
    session = made.body.session_token;
    orgId = made.body.workspace.organization_id;
    const token = await createAuthToken(made.body.user.id, "email_verify", 60_000);
    assert.equal((await call("POST", "/v1/auth/verify-email", { token }, "")).status, 200);
  });

  it("connects its Amazon account with one role, and Amazon's confirmation switches sending on", async () => {
    const setup = (await call("GET", "/v1/sending-provider")).body;
    assert.match(setup.assume_role.setup_command, /^aws iam create-role --role-name rootmail-sender/);
    const made = await call("POST", "/v1/sending-provider", { provider: "ses_role", role_arn: "arn:aws:iam::111122223333:role/rootmail-sender", region: "us-east-1" });
    assert.equal(made.status, 200, JSON.stringify(made.body));
    await until("the connection", async () => (await call("GET", "/v1/sending-provider")).body.status === "active");
  });

  it("makes an API key", async () => {
    const made = await call("POST", "/v1/api-keys", { name: "server" });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    key = made.body.key ?? made.body.secret ?? made.body.token;
    assert.ok(key, JSON.stringify(made.body));
  });

  it("adds a customer, whose domain goes live when Amazon sees its records", async () => {
    const made = await call("POST", "/v1/sub-tenants", { name: "Sunset Villas", sending_domain: "mail.sunsetvillas.example", external_id: "cus_1" }, key);
    assert.equal(made.status, 201, JSON.stringify(made.body));
    client = made.body.id;
    assert.equal(made.body.dns_records.filter((r: { required: boolean }) => r.required).length, 3);
    const early = await call("POST", "/v1/messages", { to: "a@guest.example", subject: "Hi", html: "<p>Hi</p>" }, key, { "x-rootmail-subtenant": client });
    assert.ok(early.status >= 400, "nothing leaves before the domain is accepted");

    aws.addIdentity("mail.sunsetvillas.example");
    const ready = await call("POST", `/v1/sub-tenants/${client}/verify`, {}, key);
    assert.equal(ready.body.verified, true, JSON.stringify(ready.body));
  });

  it("sends as the customer and sees it delivered", async () => {
    const made = await call("POST", "/v1/messages", { to: "guest@inbox.example", from: "stay@mail.sunsetvillas.example", subject: "Your booking", html: "<p>See you soon</p>" }, key, { "x-rootmail-subtenant": client });
    assert.ok(made.status < 300, JSON.stringify(made.body));
    await settled(made.body.id, "delivered");
    assert.deepEqual(aws.sent.at(-1), { from: "stay@mail.sunsetvillas.example", to: "guest@inbox.example", tenant: sesTenantName(client), configurationSet: "rootmail-events" });
  });

  it("a bounce comes back and the address isn't written to again", async () => {
    const as = { "x-rootmail-subtenant": client };
    const body = { to: "bounce@inbox.example", from: "stay@mail.sunsetvillas.example", subject: "Your booking", html: "<p>x</p>" };
    await settled((await call("POST", "/v1/messages", body, key, as)).body.id, "bounced");
    const again = await call("POST", "/v1/messages", body, key, as);
    await settled(again.body.id, "suppressed");
  });

  it("gets the guest's reply, filed under the customer", async () => {
    const made = await call("POST", "/v1/messages", { to: "asks@inbox.example", from: "stay@mail.sunsetvillas.example", subject: "Check-in", html: "<p>From 3pm</p>" }, key, { "x-rootmail-subtenant": client });
    const sent = await settled(made.body.id, "delivered");
    const replyTo = await until("a reply address", async () => (await call("GET", `/v1/messages/${sent.id}`, undefined, key)).body.reply_to);
    assert.match(replyTo, /^reply\+.*@reply\.rootmail\.test$/);
    const mime = `From: Guest <asks@inbox.example>\r\nTo: ${replyTo}\r\nSubject: Re: Check-in\r\nMessage-ID: <q-${stamp}@inbox.example>\r\n\r\nCan I come at noon?\r\n`;
    await aws.publish(OUR_TOPIC, `${base}/v1/webhooks/ses`, JSON.stringify({ notificationType: "Received", receipt: { recipients: [replyTo] }, mail: { source: "asks@inbox.example" }, content: Buffer.from(mime).toString("base64") }));
    const threads = await until("the reply", async () => {
      const { body } = await call("GET", "/v1/threads", undefined, key, { "x-rootmail-subtenant": client });
      return body.data?.find((t: { contact_email?: string }) => t.contact_email === "asks@inbox.example" && JSON.stringify(t).includes("noon"));
    });
    assert.ok(threads);
  });

  it("Amazon stops the customer, the platform sees why, and starts it again", async () => {
    aws.setPolicyStatus(sesTenantName(client), "DISABLED", "Complaint rate above 0.3%.");
    await processOwnAccountSweep();
    const paused = (await call("GET", `/v1/sub-tenants/${client}`, undefined, key)).body;
    assert.equal(paused.reputation.state, "paused");
    assert.equal(paused.reputation.paused_by, "amazon_policy");
    assert.match(paused.reputation.reason, /Complaint rate above 0\.3%/);
    const refused = await call("POST", "/v1/messages", { to: "guest@inbox.example", subject: "x", html: "x" }, key, { "x-rootmail-subtenant": client });
    assert.ok(refused.status >= 400);

    assert.equal((await call("POST", `/v1/sub-tenants/${client}/resume`, {}, key)).status, 200);
    const ok = await call("POST", "/v1/messages", { to: "guest@inbox.example", subject: "Back", html: "x" }, key, { "x-rootmail-subtenant": client });
    await settled(ok.body.id, "delivered");
    assert.equal(aws.sent.at(-1)!.from, "no-reply@mail.sunsetvillas.example");
  });
});
