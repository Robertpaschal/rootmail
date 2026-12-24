import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { eq, inArray } from "drizzle-orm";
import { closeQueues, closeRedis, env, getRedis } from "@rootmail/core";
import { closeDb, db, memberships, organizations, users } from "@rootmail/db";
import { marketingDailyLimitForOrg, txDailyLimitForOrg } from "../lib/wings";
import { buildServer } from "../server";

// Open try-out: with the closed beta on, OPEN_TRY lets a codeless signup
// through as an ORDINARY account, and that account's own-route sending is
// capped while our SES account is sandboxed. Every AWS call is intercepted.
const stamp = Date.now();
const addr = (k: string) => `otry-${k}-${stamp}@example.test`;
const made: string[] = [];
const saved = { BETA_INVITE_REQUIRED: env.BETA_INVITE_REQUIRED, OPEN_TRY: env.OPEN_TRY, MAIL_PROVIDER: env.MAIL_PROVIDER, SES_SANDBOX_MODE: env.SES_SANDBOX_MODE, PLATFORM_MAIL_PROVIDER: env.PLATFORM_MAIL_PROVIDER };
let app: Awaited<ReturnType<typeof buildServer>>;

async function signup(email: string, extra: Record<string, unknown> = {}) {
  made.push(email);
  // A fresh source IP per call so the per-IP signup limit never decides a test.
  return app.inject({
    method: "POST",
    url: "/v1/auth/signup",
    remoteAddress: `10.77.${Math.floor(Math.random() * 250)}.${made.length}`,
    payload: { email, password: "open-try-password", name: "Open Try", ...extra },
  });
}
async function orgFor(email: string) {
  const [row] = await db
    .select({ org: organizations })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .where(eq(users.email, email))
    .limit(1);
  return row?.org;
}

before(async () => {
  mock.method(SESv2Client.prototype, "send", async () => ({}));
  env.BETA_INVITE_REQUIRED = "true";
  app = await buildServer();
  await app.ready();
});

after(async () => {
  Object.assign(env, saved);
  await app?.close();
  if (made.length) {
    const orgIds = (await db
      .select({ id: memberships.organizationId })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(inArray(users.email, made))).map((r) => r.id);
    await db.delete(users).where(inArray(users.email, made));
    if (orgIds.length) await db.delete(organizations).where(inArray(organizations.id, orgIds));
  }
  await getRedis().quit().catch(() => {});
  mock.restoreAll();
  await closeQueues(); await closeRedis(); await closeDb();
});

describe("open try-out signup", () => {
  it("still refuses a codeless signup while the switch is off", async () => {
    env.OPEN_TRY = undefined;
    const res = await signup(addr("closed"));
    assert.equal(res.statusCode, 403);
    assert.match(res.body, /closed beta/);
    assert.equal(await orgFor(addr("closed")), undefined);
  });

  it("creates an ordinary account with no code once the switch is on", async () => {
    env.OPEN_TRY = "true";
    const res = await signup(addr("open"));
    assert.ok(res.statusCode < 300, res.body);
    const org = await orgFor(addr("open"));
    assert.ok(org, "account was created");
    assert.equal(org.isBeta, false, "a codeless account is not a beta tester");
  });

  it("does not turn away someone holding a stale code", async () => {
    env.OPEN_TRY = "true";
    const res = await signup(addr("stale"), { invite_code: "beta-NOTAREALCODE" });
    assert.ok(res.statusCode < 300, res.body);
    assert.equal((await orgFor(addr("stale")))?.isBeta, false);
  });

  it("reports the switch on /v1/beta/status", async () => {
    env.OPEN_TRY = "true";
    const res = await app.inject({ method: "GET", url: "/v1/beta/status" });
    assert.equal(res.json().open_try, true);
    assert.equal(res.json().closed, true);
  });

  it("says on /v1/beta/status which of our mail is held by the sandbox", async () => {
    env.MAIL_PROVIDER = "ses";
    env.SES_SANDBOX_MODE = undefined;
    env.PLATFORM_MAIL_PROVIDER = undefined;
    let body = (await app.inject({ method: "GET", url: "/v1/beta/status" })).json();
    assert.equal(body.platform_mail_sandboxed, true);
    assert.equal(body.own_route_sandboxed, true);

    // Our own mail on Mailgun: verification emails reach anyone, while
    // customer mail on our SES route is still held.
    env.PLATFORM_MAIL_PROVIDER = "mailgun";
    body = (await app.inject({ method: "GET", url: "/v1/beta/status" })).json();
    assert.equal(body.platform_mail_sandboxed, false);
    assert.equal(body.own_route_sandboxed, true);
    env.PLATFORM_MAIL_PROVIDER = undefined;
  });

  it("caps own-route sending only while our route is sandboxed", async () => {
    env.OPEN_TRY = "true";
    const org = (await orgFor(addr("open")))!;
    env.MAIL_PROVIDER = "ses";
    env.SES_SANDBOX_MODE = undefined;
    assert.equal(txDailyLimitForOrg(org), env.OPEN_TRY_DAILY_SEND_CAP);
    assert.equal(marketingDailyLimitForOrg(org), env.OPEN_TRY_DAILY_SEND_CAP);
    assert.notEqual(txDailyLimitForOrg({ ...org, byoActive: true }), env.OPEN_TRY_DAILY_SEND_CAP);
    env.SES_SANDBOX_MODE = "false";
    assert.notEqual(txDailyLimitForOrg(org), env.OPEN_TRY_DAILY_SEND_CAP);
    env.MAIL_PROVIDER = saved.MAIL_PROVIDER;
    env.SES_SANDBOX_MODE = saved.SES_SANDBOX_MODE;
  });
});
