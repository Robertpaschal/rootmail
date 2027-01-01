import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, describe, it, mock } from "node:test";
import { and, eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, newId, REPUTATION_MIN_VERDICTS } from "@rootmail/core";
import { smtpClient } from "@rootmail/core/smtp-client";
import { auditEntries, closeDb, db, messages, organizations, orgSendingProviders, subTenants, suppressions, users } from "@rootmail/db";
import { createSession, provisionAccount } from "../lib/auth";
import { buildServer } from "../server";
import { FakeMailgun } from "../test-support/fake-mailgun";
import { processSend } from "../../../worker/src/pipeline";
import { processReputationSweep } from "../../../worker/src/reputation";
import { forgetOrgProvider } from "../../../worker/src/providers/for-org";

// The same journey as own-account-clients.test.ts, on Mailgun and on a plain
// mail server: what a platform gets there, and what it doesn't.
const stamp = Date.now();
const prev = { enabled: env.BYO_PROVIDER_ENABLED, open: env.BYO_OPEN, key: env.PROVIDER_CREDENTIALS_KEY };
const mg = new FakeMailgun().addDomain("platform.example").addDomain("news.platform.example").addDomain("later.example", false);
const KEY = { provider: "mailgun", api_key: "key-abcdefgh12345678", domain: "platform.example" };
let app: Awaited<ReturnType<typeof buildServer>>;
let a: Awaited<ReturnType<typeof provisionAccount>>;
let auth: { authorization: string };
let hook: string;
let one: string;
let two: string;

const call = async (method: "GET" | "POST" | "PATCH" | "DELETE", url: string, payload?: Record<string, unknown>) => {
  const res = await app.inject({ method, url, headers: auth, payload });
  return { status: res.statusCode, body: res.json() as any };
};
const client = async (id: string) => (await db.select().from(subTenants).where(eq(subTenants.id, id)))[0]!;
async function send(from: string, subTenantId: string | null, to = `to-${newId("message")}@example.test`) {
  const id = newId("message");
  await db.insert(messages).values({ id, workspaceId: a.production.id, subTenantId, toEmail: to, fromEmail: from, subject: "s", status: "queued", renderedHtml: "<p>x</p>", renderedText: "x" });
  await processSend({ messageId: id, workspaceId: a.production.id }).catch(() => undefined);
  return (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
}
/** Mailgun telling us something, signed with the account's own key. */
async function report(providerMessageId: string, event: string, recipient: string, extra: Record<string, unknown> = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const token = newId("message");
  const signature = createHmac("sha256", mg.signingKey).update(`${timestamp}${token}`).digest("hex");
  const res = await app.inject({ method: "POST", url: new URL(hook).pathname, payload: {
    signature: { timestamp, token, signature },
    "event-data": { event, recipient, message: { headers: { "message-id": providerMessageId.replace(/^<|>$/g, "") } }, ...extra },
  } });
  assert.equal(res.statusCode, 200, res.body);
}
const trail = async (messageId: string) => (await db.select().from(auditEntries).where(eq(auditEntries.messageId, messageId))).map((e) => e.event);

before(async () => {
  env.BYO_PROVIDER_ENABLED = "true";
  env.BYO_OPEN = "true";
  env.PROVIDER_CREDENTIALS_KEY = "test-provider-credentials-key-0123456789";
  a = await provisionAccount({ email: `own-mg-${stamp}@example.test`, passwordHash: null, betaInviteId: "local-test-invite", name: "Own" });
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, a.user.id));
  auth = { authorization: `Bearer ${(await createSession(a.user.id, a.production.id)).token}` };
  app = await buildServer();
  await app.ready();
  mg.install();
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
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("connecting Mailgun", () => {
  it("needs a key and a domain: the signing key is read and the domain reports by itself", async () => {
    mg.hooks.set("platform.example", { delivered: ["https://theirs.example/hook"] });
    const { status, body } = await call("POST", "/v1/sending-provider", KEY);
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.status, "active");
    assert.equal(body.feedback.automatic, true);
    hook = body.webhook_url;
    const hooks = mg.hooks.get("platform.example")!;
    assert.deepEqual(Object.keys(hooks).sort(), ["clicked", "complained", "delivered", "opened", "permanent_fail", "unsubscribed"]);
    assert.deepEqual(hooks.delivered, ["https://theirs.example/hook", hook], "the address they already listen on stays");
  });

  it("connecting again adds nothing twice", async () => {
    await call("POST", "/v1/sending-provider", KEY);
    assert.deepEqual(mg.hooks.get("platform.example")!.opened, [hook]);
  });

  it("a key that can only send asks for the signing key, then shows the address to add by hand", async () => {
    mg.sendOnly = true;
    const refused = await call("POST", "/v1/sending-provider", KEY);
    assert.equal(refused.status, 400);
    assert.match(refused.body.error.message, /signing key/);
    const { body } = await call("POST", "/v1/sending-provider", { ...KEY, webhook_signing_key: mg.signingKey });
    assert.equal(body.feedback.automatic, false);
    mg.sendOnly = false;
    const again = await call("POST", "/v1/sending-provider/check");
    assert.equal(again.body.feedback.automatic, true);
  });
});

describe("the platform's own mail on Mailgun", () => {
  it("can use another domain that account has verified, and not one it hasn't", async () => {
    const from = (email: string) => call("POST", "/v1/messages", { from: email, to: `x-${stamp}@example.test`, subject: "Hi", html: "<p>Hi</p>" });
    assert.equal((await from("hi@news.platform.example")).status, 202);
    assert.ok(mg.hooks.get("news.platform.example")?.permanent_fail?.includes(hook), "and it reports back too");
    assert.match((await from("hi@later.example")).body.error.message, /isn't verified at your provider/);
  });

  it("opens and clicks come back, once each, and follow the domain's own tracking setting", async () => {
    forgetOrgProvider(a.organizationId);
    const m = await send("hi@platform.example", null);
    assert.equal(m.status, "sent", m.error ?? "");
    assert.equal(mg.sent.at(-1)!.tracking, null);
    await report(m.providerMessageId!, "delivered", m.toEmail);
    await report(m.providerMessageId!, "opened", m.toEmail, { "client-info": { "user-agent": "Mail" } });
    await report(m.providerMessageId!, "opened", m.toEmail);
    await report(m.providerMessageId!, "clicked", m.toEmail, { url: "https://platform.example/x" });
    const events = await trail(m.id);
    assert.deepEqual(["delivered", "opened", "clicked"].map((e) => events.filter((x) => x === e).length), [1, 1, 1]);
    assert.equal((await db.select().from(messages).where(eq(messages.id, m.id)))[0]!.status, "delivered");
  });
});

describe("clients on Mailgun", () => {
  it("puts each client's domain in the account and asks for Mailgun's own records", async () => {
    const made = await call("POST", "/v1/sub-tenants", { name: "One", sending_domain: "one.example" });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    one = made.body.id;
    assert.ok(mg.domains.has("one.example"));
    assert.deepEqual(made.body.dns_records.filter((r: any) => r.required).map((r: any) => r.type), ["TXT", "TXT"]);
    mg.addDomain("one.example");
    assert.equal((await call("POST", `/v1/sub-tenants/${one}/verify`)).body.verified, true);
    assert.ok(mg.hooks.get("one.example")?.complained?.includes(hook));
    mg.addDomain("two.example");
    two = (await call("POST", "/v1/sub-tenants", { name: "Two", sending_domain: "two.example" })).body.id;
  });

  it("each sends from its own Mailgun domain, and a bounce is suppressed for that client alone", async () => {
    forgetOrgProvider(a.organizationId);
    const m = await send("hi@one.example", one);
    assert.equal(m.status, "sent", m.error ?? "");
    assert.equal(mg.sent.at(-1)!.domain, "one.example");
    await report(m.providerMessageId!, "failed", m.toEmail, { severity: "permanent", reason: "bounce" });
    const sup = await db.select().from(suppressions).where(and(eq(suppressions.workspaceId, a.production.id), eq(suppressions.email, m.toEmail)));
    assert.deepEqual(sup.map((s) => s.subTenantId), [one]);
    assert.equal((await send("hi@one.example", two)).status, "failed", "no client can use another's domain");
  });

  it("a client whose list goes bad is stopped by itself, and the other keeps sending", async () => {
    for (let i = 0; i < REPUTATION_MIN_VERDICTS + 2; i++) {
      const m = await send("hi@one.example", one);
      await report(m.providerMessageId!, i % 3 ? "delivered" : "failed", m.toEmail, i % 3 ? {} : { severity: "permanent" });
    }
    await processReputationSweep();
    assert.equal((await client(one)).reputationState, "paused");
    assert.notEqual((await send("hi@one.example", one)).status, "sent");
    assert.equal((await send("hi@two.example", two)).status, "sent");
  });

  it("a client can be kept on Rootmail's setup beside it", async () => {
    const { status, body } = await call("PATCH", `/v1/sub-tenants/${two}`, { sends_through: "rootmail" });
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal((await client(two)).identityAccount, null);
  });
});

describe("a plain mail server", () => {
  it("sends for the platform and for a client whose domain it proved, and reports nothing back", async () => {
    mock.method(smtpClient, "verifySmtpLogin", async () => ({ ok: true }));
    const handed: { from: string; to: string }[] = [];
    mock.method(smtpClient, "sendSmtpRaw", async (_login: unknown, env_: { from: string; to: string }) => void handed.push(env_));
    const { status, body } = await call("POST", "/v1/sending-provider", {
      provider: "smtp", host: "smtp.platform.example", port: 587, username: "u", password: "p", sending_domains: ["platform.example"],
    });
    assert.equal(status, 200, JSON.stringify(body));
    assert.equal(body.feedback.kind, "none");
    assert.equal(body.webhook_url, null);
    const three = (await call("POST", "/v1/sub-tenants", { name: "Three", sending_domain: "three.example" })).body.id;
    assert.equal((await call("POST", `/v1/sub-tenants/${three}/verify`)).body.verified, true);
    forgetOrgProvider(a.organizationId);
    const m = await send("hi@three.example", three);
    assert.equal(m.status, "sent", m.error ?? "");
    assert.deepEqual(handed.at(-1), { from: "hi@three.example", to: m.toEmail });
    assert.equal((await call("POST", `/v1/sub-tenants/${three}/pause`, {})).status, 200);
    assert.notEqual((await send("hi@three.example", three)).status, "sent", "a person can still stop one client");
  });
});
