import assert from "node:assert/strict";
import { after, describe, it, mock } from "node:test";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { eq, inArray } from "drizzle-orm";
import { closeQueues, closeRedis, env, newId } from "@rootmail/core";
import { closeDb, db, ensureInternalAccount, memberships, messages, organizations, users } from "@rootmail/db";
import { provisionAccount } from "../lib/auth";
import { createAuthToken } from "../lib/auth-tokens";
import { buildServer } from "../server";
import { ensureTesterIdentity, isSesSimulatorAddress, isTesterVerified } from "../lib/ses-provisioning";
import {
  deleteProbeAccounts,
  isProbeEmail,
  newProbeEmail,
  probeSandbox,
  readVerification,
  runCli,
  sweepProbeAccounts,
  verifyLinkFrom,
} from "./signup-probe";

const madeUsers: string[] = [];
const madeOrgs: string[] = [];
const madeMessages: string[] = [];
after(async () => {
  if (madeMessages.length) await db.delete(messages).where(inArray(messages.id, madeMessages));
  if (madeOrgs.length) await db.delete(organizations).where(inArray(organizations.id, madeOrgs));
  if (madeUsers.length) await db.delete(users).where(inArray(users.id, madeUsers));
  await closeQueues(); await closeRedis(); await closeDb();
});

async function probeAccount(email: string, createdAt?: Date) {
  const a = await provisionAccount({ email, passwordHash: null, name: "Signup check", organizationName: "Signup check test" });
  madeUsers.push(a.user.id); madeOrgs.push(a.organizationId);
  if (createdAt) await db.update(users).set({ createdAt }).where(eq(users.id, a.user.id));
  return a;
}

describe("signup:probe addresses", () => {
  it("makes only SES simulator probe addresses, and recognises nothing else", () => {
    const e = newProbeEmail(new Date("2026-12-22T14:05:09Z"), "0a1b2c3d");
    assert.equal(e, "success+signup-probe-20261222140509-0a1b2c3d@simulator.amazonses.com");
    assert.equal(isProbeEmail(e), true);
    assert.equal(isProbeEmail(newProbeEmail()), true);
    for (const bad of ["admin@rootmail.io", "success@simulator.amazonses.com", "success+signup-probe-20261222140509-0a1b2c3d@simulator.amazonses.com.evil.test", "x+success+signup-probe-20261222140509-0a1b2c3d@simulator.amazonses.com"]) {
      assert.equal(isProbeEmail(bad), false, bad);
    }
  });

  it("reads the verify link out of the stored verification email", () => {
    const html = '<p><a href="https://app.rootmail.io/verify-email?token=ab%2Bc_9">Verify email</a></p>';
    assert.equal(verifyLinkFrom(html), "/verify-email?token=ab%2Bc_9");
    assert.equal(verifyLinkFrom("<p>no link</p>"), null);
    assert.equal(verifyLinkFrom(null), null);
  });

  it("never asks Amazon to confirm a simulator address, which SES delivers to as it is", async () => {
    assert.equal(isSesSimulatorAddress("success+x@simulator.amazonses.com"), true);
    assert.equal(isSesSimulatorAddress("someone@gmail.com"), false);
    assert.deepEqual(await ensureTesterIdentity("success+x@simulator.amazonses.com"), { ok: true, value: { status: "verified", created: false } });
    assert.equal(await isTesterVerified("success+x@simulator.amazonses.com"), true);
  });
});

describe("signup:probe accounts", () => {
  it("finds the sandbox, reads the verification email, and deletes only probe accounts", async () => {
    const email = newProbeEmail();
    const a = await probeAccount(email);
    assert.equal(await probeSandbox(email), a.sandbox.id);

    const internal = await ensureInternalAccount();
    const msgId = newId("message");
    madeMessages.push(msgId);
    await db.insert(messages).values({
      id: msgId, workspaceId: internal.workspaceId, toEmail: email, fromEmail: "no-reply@rootmail.io",
      subject: "Verify your email", status: "delivered",
      renderedHtml: '<a href="https://app.rootmail.io/verify-email?token=tok123">Verify</a>',
    });
    assert.deepEqual(await readVerification(email), { status: "delivered", link: "/verify-email?token=tok123" });

    const lines: string[] = [];
    assert.equal(await runCli(["verify-link", email, "1"], { out: (l) => lines.push(l), err: () => {}, sleep: async () => {} }), 0);
    assert.deepEqual(lines, ["status delivered", "link /verify-email?token=tok123"]);

    // Production's platform configuration set publishes no delivery events, so
    // "sent" (SES accepted it) is enough; a queued one is not.
    await db.update(messages).set({ status: "sent" }).where(eq(messages.id, msgId));
    assert.equal(await runCli(["verify-link", email, "1"], { out: () => {}, err: () => {}, sleep: async () => {} }), 0);
    await db.update(messages).set({ status: "queued" }).where(eq(messages.id, msgId));
    assert.equal(await runCli(["verify-link", email, "1"], { out: () => {}, err: () => {}, sleep: async () => {} }), 1);

    // A real address is refused outright, and a real account survives.
    assert.equal(await runCli(["delete", "admin@rootmail.io"], { out: () => {}, err: () => {} }), 2);
    const real = await provisionAccount({ email: `real-${Date.now()}@example.test`, passwordHash: null });
    madeUsers.push(real.user.id); madeOrgs.push(real.organizationId);
    assert.equal(await deleteProbeAccounts([real.user.email]), 0);
    assert.equal((await db.select().from(users).where(eq(users.id, real.user.id))).length, 1);

    assert.equal(await deleteProbeAccounts([email]), 1);
    assert.equal((await db.select().from(users).where(eq(users.email, email))).length, 0);
    assert.equal((await db.select().from(organizations).where(eq(organizations.id, a.organizationId))).length, 0);
  });

  it("keeps an organization a real person belongs to, even if a probe user is in it", async () => {
    const email = newProbeEmail();
    const a = await probeAccount(email);
    const real = await provisionAccount({ email: `member-${Date.now()}@example.test`, passwordHash: null });
    madeUsers.push(real.user.id); madeOrgs.push(real.organizationId);
    await db.insert(memberships).values({ id: newId("membership"), userId: real.user.id, organizationId: a.organizationId, role: "admin" });
    await deleteProbeAccounts([email]);
    assert.equal((await db.select().from(organizations).where(eq(organizations.id, a.organizationId))).length, 1);
  });

  it("sweeps only probe accounts older than an hour", async () => {
    const old = newProbeEmail(new Date(Date.now() - 2 * 3600_000));
    const fresh = newProbeEmail();
    await probeAccount(old, new Date(Date.now() - 2 * 3600_000));
    await probeAccount(fresh);
    assert.ok((await sweepProbeAccounts()) >= 1);
    assert.equal((await db.select().from(users).where(eq(users.email, old))).length, 0);
    assert.equal((await db.select().from(users).where(eq(users.email, fresh))).length, 1);
    await deleteProbeAccounts([fresh]);
  });
});

describe("the stranger check's HTTP path (what deploy-canary.sh journey_ok drives)", () => {
  it("signs up with no code, verifies, sends from the Sandbox, deletes the account, and can no longer sign in", async () => {
    const saved = { BETA_INVITE_REQUIRED: env.BETA_INVITE_REQUIRED, OPEN_TRY: env.OPEN_TRY };
    mock.method(SESv2Client.prototype, "send", async () => { throw new Error("no AWS call is expected for a simulator address"); });
    env.BETA_INVITE_REQUIRED = "true";
    env.OPEN_TRY = "true";
    const app = await buildServer();
    await app.ready();
    try {
      const email = newProbeEmail();
      const org = `Signup check ${Date.now()}`;
      const password = `probe-${Date.now()}-password`;
      const ip = { remoteAddress: `10.88.${Math.floor(Math.random() * 250)}.7` };
      const up = await app.inject({ method: "POST", url: "/v1/auth/signup", ...ip, payload: { email, password, name: "Signup check", organization_name: org } });
      assert.equal(up.statusCode, 201, up.body);
      const token = up.json().session_token as string;
      assert.match(token, /^rms_/);
      const [u] = await db.select().from(users).where(eq(users.email, email));
      madeUsers.push(u.id);
      const auth = { authorization: `Bearer ${token}` };

      const verifyToken = await createAuthToken(u.id, "email_verify", 60_000);
      const v = await app.inject({ method: "POST", url: "/v1/auth/verify-email", payload: { token: verifyToken } });
      assert.equal(v.statusCode, 200, v.body);
      assert.equal(v.json().verified, true);
      const me = await app.inject({ method: "GET", url: "/v1/auth/me", headers: auth });
      assert.equal(me.statusCode, 200, me.body);
      assert.match(me.body, /"email_verified":true/);

      const sandbox = await probeSandbox(email);
      assert.ok(sandbox);
      const ws = { ...auth, "x-rootmail-workspace": sandbox! };
      const send = await app.inject({ method: "POST", url: "/v1/messages", headers: ws, payload: { to: "delivered@test.rootmail.dev", type: "transactional", subject: "My first rootmail email", html: "<p>Hello from a new account.</p>", text: "Hello from a new account." } });
      assert.ok(send.statusCode >= 200 && send.statusCode < 300, send.body);
      const audit = await app.inject({ method: "GET", url: `/v1/messages/${send.json().id}/audit`, headers: ws });
      assert.equal(audit.statusCode, 200, audit.body);

      const del = await app.inject({ method: "DELETE", url: "/v1/account", headers: auth, payload: { confirm: org } });
      assert.equal(del.statusCode, 200, del.body);
      assert.equal(del.json().deleted, true);
      const login = await app.inject({ method: "POST", url: "/v1/auth/login", ...ip, payload: { email, password } });
      assert.equal(login.statusCode, 401, login.body);
      assert.equal((await db.select().from(users).where(eq(users.email, email))).length, 0);
    } finally {
      Object.assign(env, saved);
      await app.close();
      mock.restoreAll();
    }
  });
});
