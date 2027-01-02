import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { and, eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, newId } from "@rootmail/core";
import { awsAssume } from "@rootmail/core/aws-assume";
import { sesTenantName } from "@rootmail/core/own-ses";
import { auditEntries, closeDb, db, messages, organizations, rootmailRouteHours, orgSendingProviders, senderIdentities, subTenants, transactionalDailyUsage, users, verifiedRecipients } from "@rootmail/db";
import { createSession, provisionAccount } from "../lib/auth";
import { buildServer } from "../server";
import { FakeAws } from "../test-support/fake-aws";
import { processOwnAccountSweep } from "../../../worker/src/own-accounts";
import { processSend } from "../../../worker/src/pipeline";
import { forgetOrgProvider } from "../../../worker/src/providers/for-org";

// A platform on its own Amazon account, from connecting to a paused customer.
const stamp = Date.now();
const ROLE = "arn:aws:iam::111122223333:role/rootmail-sender";
const prev = { enabled: env.BYO_PROVIDER_ENABLED, open: env.BYO_OPEN, key: env.PROVIDER_CREDENTIALS_KEY, assumer: env.BYO_ASSUMER_ROLE_ARN };
const aws = new FakeAws().addIdentity("platform.example");
let app: Awaited<ReturnType<typeof buildServer>>;
let a: Awaited<ReturnType<typeof provisionAccount>>;
let auth: { authorization: string };
let one: string;
let two: string;

const call = async (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: Record<string, unknown>, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method, url, headers: { ...auth, ...headers }, payload });
  return { status: res.statusCode, body: res.json() as any };
};
const client = async (id: string) => (await db.select().from(subTenants).where(eq(subTenants.id, id)))[0]!;
const connection = async () => (await db.select().from(orgSendingProviders).where(eq(orgSendingProviders.organizationId, a.organizationId)))[0]!;
/** Queue one message and run it through the worker. */
async function send(from: string, subTenantId: string | null, to = `to-${newId("message")}@example.test`) {
  const id = newId("message");
  await db.insert(messages).values({ id, workspaceId: a.production.id, subTenantId, toEmail: to, fromEmail: from, subject: "s", status: "queued", renderedHtml: "<p>x</p>", renderedText: "x" });
  await processSend({ messageId: id, workspaceId: a.production.id }).catch(() => undefined);
  return (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
}
/** Wait for work the API started and didn't wait for. */
async function until(done: () => Promise<boolean>) {
  for (let i = 0; i < 50 && !(await done()); i++) await new Promise((r) => setTimeout(r, 50));
}

before(async () => {
  env.BYO_PROVIDER_ENABLED = "true";
  env.BYO_OPEN = "true";
  env.PROVIDER_CREDENTIALS_KEY = "test-provider-credentials-key-0123456789";
  env.BYO_ASSUMER_ROLE_ARN = "arn:aws:iam::130299713609:role/rootmail-byo-assumer";
  a = await provisionAccount({ email: `own-${stamp}@example.test`, passwordHash: null, betaInviteId: "local-test-invite", name: "Own" });
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, a.user.id));
  auth = { authorization: `Bearer ${(await createSession(a.user.id, a.production.id)).token}` };
  app = await buildServer();
  await app.ready();
  aws.install();
  mock.method(awsAssume, "assumeTenantRole", async () => ({ accessKeyId: "ASIA", secretAccessKey: "s", sessionToken: "t", expiration: new Date(Date.now() + 900_000) }));
});

after(async () => {
  await app?.close();
  if (a) {
    await db.delete(organizations).where(eq(organizations.id, a.organizationId));
    await db.delete(users).where(eq(users.id, a.user.id));
  }
  mock.restoreAll();
  env.BYO_PROVIDER_ENABLED = prev.enabled;
  env.BYO_OPEN = prev.open;
  env.PROVIDER_CREDENTIALS_KEY = prev.key;
  env.BYO_ASSUMER_ROLE_ARN = prev.assumer;
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("connecting", () => {
  it("needs the role and nothing else: the topic and event set are made there", async () => {
    const { status, body } = await call("POST", "/v1/sending-provider", { provider: "ses_role", role_arn: ROLE, region: "us-east-1" });
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.status, "awaiting_feedback");
    assert.deepEqual(body.clients, { separate: true, missing_permissions: [], sandbox: false });
    assert.equal(aws.destinations.get("rootmail-events"), body.sns_topic_arn);
    assert.deepEqual(aws.subscriptions.at(-1), { topicArn: body.sns_topic_arn, endpoint: body.webhook_url });
  });

  it("a new key for the same account keeps sending", async () => {
    await db.update(orgSendingProviders).set({ status: "active" }).where(eq(orgSendingProviders.organizationId, a.organizationId));
    const { body } = await call("POST", "/v1/sending-provider", { provider: "ses_role", role_arn: ROLE, region: "us-east-1" });
    assert.equal(body.status, "active");
  });

  it("refuses a topic in some other account", async () => {
    const { status, body } = await call("POST", "/v1/sending-provider", { provider: "ses_role", role_arn: ROLE, region: "us-east-1", sns_topic_arn: "arn:aws:sns:us-east-1:999988887777:x" });
    assert.equal(status, 400);
    assert.match(JSON.stringify(body), /999988887777/);
  });

  it("coming back after trying another provider asks Amazon at a new address, because it confirms one only once", async () => {
    const before = aws.subscriptions.at(-1)!.endpoint;
    await db.update(orgSendingProviders).set({ provider: "smtp", snsTopicArn: null }).where(eq(orgSendingProviders.organizationId, a.organizationId));
    const { body } = await call("POST", "/v1/sending-provider", { provider: "ses_role", role_arn: ROLE, region: "us-east-1" });
    assert.equal(body.status, "awaiting_feedback");
    assert.notEqual(body.webhook_url, before);
    assert.equal(aws.subscriptions.at(-1)!.endpoint, body.webhook_url);
    await db.update(orgSendingProviders).set({ status: "active" }).where(eq(orgSendingProviders.organizationId, a.organizationId));
  });
});

describe("clients", () => {
  it("adds the client's domain to the platform's account and asks for Amazon's records only", async () => {
    const { status, body } = await call("POST", "/v1/sub-tenants", { name: "One", sending_domain: "one.example" });
    assert.equal(status, 201, JSON.stringify(body));
    one = body.id;
    assert.ok(aws.identities.has("one.example"));
    const required = body.dns_records.filter((r: { required: boolean }) => r.required);
    assert.deepEqual(required.map((r: { type: string }) => r.type), ["CNAME", "CNAME", "CNAME"]);
    assert.equal(body.status, "pending_verification");
    assert.match(body.setup_note, /DKIM/);
  });

  it("gives it a tenant of its own once Amazon accepts the domain", async () => {
    aws.addIdentity("one.example");
    const { body } = await call("POST", `/v1/sub-tenants/${one}/verify`);
    assert.equal(body.verified, true);
    assert.equal(body.ses_tenant, sesTenantName(one));
    aws.addIdentity("two.example");
    two = (await call("POST", "/v1/sub-tenants", { name: "Two", sending_domain: "two.example" })).body.id;
    assert.equal((await client(two)).status, "verified", "a domain already there is ready at once");
    assert.equal(aws.tenants.size, 2);
  });

  it("sends each client's mail under its own tenant", async () => {
    forgetOrgProvider(a.organizationId);
    assert.equal((await send("hi@one.example", one)).status, "sent");
    assert.equal((await send("hi@two.example", two)).status, "sent");
    assert.deepEqual(aws.sent.slice(-2).map((m) => m.tenant), [sesTenantName(one), sesTenantName(two)]);
    assert.ok(aws.sent.every((m) => m.configurationSet === "rootmail-events"));
  });

  it("a client may send as the platform, still counted as the client", async () => {
    const m = await send("news@platform.example", one);
    assert.equal(m.status, "sent", m.error ?? "");
    assert.equal(aws.sent.at(-1)!.tenant, sesTenantName(one));
    assert.deepEqual((await client(one)).sesTenantIdentities, ["one.example", "platform.example"]);
  });

  it("no client, and no platform mail, can use another client's domain", async () => {
    // The account lists every client's domain, which is exactly the trap.
    await call("POST", "/v1/sending-provider/check");
    forgetOrgProvider(a.organizationId);
    for (const as of [two, null]) {
      const m = await send("hi@one.example", as);
      assert.equal(m.status, "failed");
      assert.match(m.error ?? "", /one of your clients/);
    }
    const refused = await call("POST", "/v1/messages", { to: "x@example.test", from: "hi@one.example", subject: "s", html: "x" }, { "x-rootmail-subtenant": two });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
  });

  it("with no address named, uses one this account verified and not a client's", async () => {
    await db.insert(senderIdentities).values({ id: newId("senderIdentity"), organizationId: a.organizationId, email: `old-${stamp}@elsewhere.example`, status: "verified", isDefault: true });
    const { status, body } = await call("POST", "/v1/messages", { to: "x@example.test", subject: "s", html: "x" });
    assert.ok(status < 300, JSON.stringify(body));
    assert.equal(body.from_email ?? body.from?.email ?? body.from, "no-reply@platform.example");
  });

  it("an address on a domain the account verified needs no confirmation mail", async () => {
    const ok = await call("POST", "/v1/senders", { email: `hello-${stamp}@platform.example` });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
    assert.equal(ok.body.status, "verified");
    assert.equal((await call("POST", "/v1/senders", { email: "me@nowhere.example" })).status, 400);
  });
});

describe("pausing", () => {
  it("shows a pause Amazon made, with its words, and leaves the other client alone", async () => {
    aws.setPolicyStatus(sesTenantName(one), "DISABLED", "Bounce rate above 10%.");
    await processOwnAccountSweep();
    const st = await client(one);
    assert.equal(st.reputationState, "paused");
    assert.equal(st.reputationSource, "amazon_policy");
    assert.match(st.reputationReason ?? "", /Bounce rate above 10%/);
    assert.equal((await client(two)).reputationState, "ok");
    assert.equal((await send("hi@two.example", two)).status, "sent");
    assert.equal((await send("hi@one.example", one)).status, "failed");
  });

  it("resuming starts the client at Amazon too, and sticks", async () => {
    const { status, body } = await call("POST", `/v1/sub-tenants/${one}/resume`);
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(aws.tenants.get(sesTenantName(one))!.customer, "REINSTATED");
    await processOwnAccountSweep();
    assert.equal((await client(one)).reputationState, "ok");
    assert.equal((await send("hi@one.example", one)).status, "sent");
  });

  it("a stop by Amazon's own team can't be lifted from here, and lifts by itself", async () => {
    aws.setAmazonStatus(sesTenantName(one), "DISABLED", "Under review.");
    // The send finds out before the sweep does.
    const m = await send("hi@one.example", one);
    assert.equal(m.status, "failed");
    assert.match(m.error ?? "", /Under review/);
    assert.equal((await client(one)).reputationSource, "amazon");
    assert.equal((await connection()).lastError, null, "the account itself is fine");
    const refused = await call("POST", `/v1/sub-tenants/${one}/resume`);
    assert.equal(refused.status, 400);
    assert.match(JSON.stringify(refused.body), /Support Center/);

    aws.setAmazonStatus(sesTenantName(one), "ENABLED");
    await processOwnAccountSweep();
    assert.equal((await client(one)).reputationState, "ok");
    assert.equal((await send("hi@one.example", one)).status, "sent");
  });

  it("a person can pause a client and start it again as often as they like", async () => {
    for (let i = 0; i < 4; i++) {
      const paused = await call("POST", `/v1/sub-tenants/${two}/pause`, { reason: "Invoice overdue" });
      assert.equal(paused.status, 200, JSON.stringify(paused.body));
      assert.equal(paused.body.reputation.paused_by, "person");
      assert.equal(aws.tenants.get(sesTenantName(two))!.customer, "DISABLED");
      await processOwnAccountSweep();
      assert.equal((await client(two)).reputationSource, "person", "the sweep doesn't relabel it");
      assert.equal((await call("POST", `/v1/sub-tenants/${two}/resume`)).status, 200);
    }
    const trail = await db.select().from(auditEntries).where(and(eq(auditEntries.subTenantId, two), eq(auditEntries.event, "tenant_paused")));
    assert.equal(trail.length, 4);
  });
});

describe("both setups at once", () => {
  const mine = `me-${stamp}@elsewhere-two.example`;
  let ours: string;
  /** Where the last message left from: their Amazon account, or Rootmail's setup (the mock provider here). */
  const left = async (from: string, as: string | null) => {
    const before = aws.sent.length;
    const m = await send(from, as);
    return { ok: m.status !== "failed", error: m.error, theirs: aws.sent.length > before, provider: m.provider };
  };

  it("an address added to Rootmail's setup leaves through it, and the rest keeps leaving through theirs", async () => {
    const added = await call("POST", "/v1/senders", { email: mine, sends_through: "rootmail" });
    assert.equal(added.status, 201, JSON.stringify(added.body));
    assert.equal(added.body.status, "pending", "its mailbox confirms it, as without an account");
    assert.equal(added.body.sends_through, "rootmail");
    assert.equal((await call("POST", "/v1/messages", { to: "x@example.test", from: mine, subject: "s", html: "x" })).status, 422);
    assert.equal((await call("POST", `/v1/senders/${added.body.id}/check`)).body.status, "verified");
    forgetOrgProvider(a.organizationId);
    for (let i = 0; i < 2; i++) {
      assert.deepEqual(await left(mine, null), { ok: true, error: null, theirs: false, provider: "mock" });
      assert.deepEqual(await left("news@platform.example", null), { ok: true, error: null, theirs: true, provider: "ses" });
    }
    assert.ok((await call("POST", "/v1/messages", { to: "x@example.test", from: mine, subject: "s", html: "x" })).status < 300);
  });

  it("keeps going when their account is the one with a problem", async () => {
    const { credentials } = await connection();
    await db.update(orgSendingProviders).set({ credentials: "broken" }).where(eq(orgSendingProviders.organizationId, a.organizationId));
    forgetOrgProvider(a.organizationId);
    assert.equal((await left("news@platform.example", null)).ok, false, "theirs fails out loud and never moves to ours");
    assert.equal((await left(mine, null)).ok, true);
    await db.update(orgSendingProviders).set({ credentials }).where(eq(orgSendingProviders.organizationId, a.organizationId));
    forgetOrgProvider(a.organizationId);
  });

  it("a client can be kept on Rootmail's setup, and the sweep leaves it there", async () => {
    const made = await call("POST", "/v1/sub-tenants", { name: "Ours", sending_domain: "ours.example", sends_through: "rootmail" });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    ours = made.body.id;
    assert.equal(made.body.sending_account, "rootmail");
    assert.equal(aws.identities.has("ours.example"), false, "nothing is added to their account");
    assert.equal((await call("POST", `/v1/sub-tenants/${ours}/verify`)).body.verified, true);
    await processOwnAccountSweep();
    assert.equal((await client(ours)).identityAccount, null);
    assert.deepEqual(await left("hi@ours.example", ours), { ok: true, error: null, theirs: false, provider: "mock" });
    // Its key still can't borrow a neighbour's domain, on either setup.
    assert.equal((await call("POST", "/v1/messages", { to: "x@example.test", from: "hi@two.example", subject: "s", html: "x" }, { "x-rootmail-subtenant": ours })).status, 400);
    assert.equal((await call("POST", "/v1/messages", { to: "x@example.test", from: "hi@ours.example", subject: "s", html: "x" }, { "x-rootmail-subtenant": two })).status, 400);
  });

  it("moves a client across and back, proving the domain in each account", async () => {
    aws.addIdentity("ours.example");
    const there = await call("PATCH", `/v1/sub-tenants/${ours}`, { sends_through: "own" });
    assert.equal(there.body.status, "verified", JSON.stringify(there.body));
    assert.equal(there.body.sending_account, "ses");
    assert.equal((await left("hi@ours.example", ours)).theirs, true);

    assert.equal((await call("POST", `/v1/sub-tenants/${ours}/pause`, { reason: "late" })).status, 200);
    assert.equal((await call("PATCH", `/v1/sub-tenants/${ours}`, { sends_through: "rootmail" })).status, 400, "not a way out of a pause");
    assert.equal((await call("POST", `/v1/sub-tenants/${ours}/resume`)).status, 200);

    const back = await call("PATCH", `/v1/sub-tenants/${ours}`, { sends_through: "rootmail" });
    assert.equal(back.body.status, "pending_verification");
    assert.equal(back.body.ses_tenant, null);
    assert.equal((await call("POST", `/v1/sub-tenants/${ours}/verify`)).body.verified, true);
    assert.equal((await left("hi@ours.example", ours)).theirs, false);
  });

  it("only what goes through Rootmail's setup is held to its limits", async () => {
    const saved = { provider: env.MAIL_PROVIDER, sandbox: env.SES_SANDBOX_MODE };
    env.MAIL_PROVIDER = "ses";
    env.SES_SANDBOX_MODE = "true";
    try {
      const post = (from: string, to: string) => call("POST", "/v1/messages", { to, from, subject: "s", html: "x" });
      const access = (await call("GET", "/v1/testing/recipients")).body;
      assert.equal(access.required, false);
      assert.equal(access.rootmail_required, true);
      assert.equal(access.rootmail_daily_limit, env.ROOTMAIL_ROUTE_DAILY_CAP);

      assert.match(JSON.stringify((await post(mine, "stranger@example.test")).body), /not confirmed/);
      await db.insert(verifiedRecipients).values({ id: newId("verifiedRecipient"), workspaceId: a.production.id, email: "friend@example.test", status: "verified" });
      await db.update(transactionalDailyUsage).set({ sentRootmail: env.ROOTMAIL_ROUTE_DAILY_CAP - 1 }).where(eq(transactionalDailyUsage.organizationId, a.organizationId));
      await db.delete(rootmailRouteHours);
      assert.ok((await post(mine, "friend@example.test")).status < 300);
      const full = await post(mine, "friend@example.test");
      assert.equal(full.status, 402, JSON.stringify(full.body));
      assert.match(JSON.stringify(full.body), /Mail from your own provider doesn't have this limit/);
      assert.ok((await post("news@platform.example", "stranger@example.test")).status < 300, "their own account isn't");
    } finally {
      env.MAIL_PROVIDER = saved.provider;
      env.SES_SANDBOX_MODE = saved.sandbox;
    }
  });

  it("an address can change its mind", async () => {
    const id = (await call("GET", "/v1/senders")).body.data.find((s: { email: string }) => s.email === mine).id;
    assert.equal((await call("PATCH", `/v1/senders/${id}`, { sends_through: "own" })).status, 400, "their account doesn't know it");
    assert.equal((await left(mine, null)).theirs, false, "and a refusal changes nothing");
    aws.addIdentity("elsewhere-two.example");
    await call("POST", "/v1/sending-provider/check");
    const moved = await call("PATCH", `/v1/senders/${id}`, { sends_through: "own" });
    assert.equal(moved.body.status, "verified", JSON.stringify(moved.body));
    forgetOrgProvider(a.organizationId);
    assert.equal((await left(mine, null)).theirs, true);
    assert.equal((await call("PATCH", `/v1/senders/${id}`, { sends_through: "rootmail" })).body.sends_through, "rootmail");
  });
});

describe("when the account changes", () => {
  it("names a missing permission, still delivers, and picks up once it is added", async () => {
    aws.denied.add("ses:CreateTenant");
    aws.addIdentity("three.example");
    const three = (await call("POST", "/v1/sub-tenants", { name: "Three", sending_domain: "three.example" })).body.id;
    assert.equal((await client(three)).status, "verified");
    assert.deepEqual((await call("GET", "/v1/sending-provider")).body.clients.missing_permissions, ["ses:CreateTenant"]);
    forgetOrgProvider(a.organizationId);
    assert.equal((await send("hi@three.example", three)).status, "sent");
    assert.equal(aws.sent.at(-1)!.tenant, null);

    aws.denied.clear();
    const { body } = await call("POST", "/v1/sending-provider/check");
    assert.deepEqual(body.clients.missing_permissions, []);
    await until(async () => Boolean((await client(three)).sesTenantName));
    forgetOrgProvider(a.organizationId);
    await send("hi@three.example", three);
    assert.equal(aws.sent.at(-1)!.tenant, sesTenantName(three));
  });

  it("disconnecting stops clients until their domains are verified at Rootmail", async () => {
    const { body } = await call("DELETE", "/v1/sending-provider");
    assert.equal(body.clients_moving, 3);
    const st = await client(one);
    assert.equal(st.status, "pending_verification");
    assert.equal(st.identityAccount, null);
    assert.ok(aws.identities.has("one.example"), "nothing is removed from their account");
  });
});
