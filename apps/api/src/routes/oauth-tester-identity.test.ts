import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { eq, inArray } from "drizzle-orm";
import { closeQueues, closeRedis, env, getRedis } from "@rootmail/core";
import { closeDb, db, memberships, organizations, users } from "@rootmail/db";
import { buildServer } from "../server";

// A Google or GitHub signup proves the address to rootmail, not to our email
// provider. While our SES account is sandboxed, the new account must get the
// same Amazon confirmation request a password signup gets, or its first send
// to its own address (what onboarding asks for) is refused.
const stamp = Date.now();
const made: string[] = [];
const saved = { BETA_INVITE_REQUIRED: env.BETA_INVITE_REQUIRED, OPEN_TRY: env.OPEN_TRY, MAIL_PROVIDER: env.MAIL_PROVIDER, SES_SANDBOX_MODE: env.SES_SANDBOX_MODE, INTERNAL_API_SECRET: env.INTERNAL_API_SECRET };
const created: string[] = [];
let app: Awaited<ReturnType<typeof buildServer>>;

before(async () => {
  mock.method(SESv2Client.prototype, "send", async (cmd: { constructor: { name: string }; input: { EmailIdentity?: string } }) => {
    if (cmd.constructor.name === "GetEmailIdentityCommand") throw Object.assign(new Error("not found"), { name: "NotFoundException" });
    if (cmd.constructor.name === "CreateEmailIdentityCommand") created.push(String(cmd.input.EmailIdentity));
    return {};
  });
  env.INTERNAL_API_SECRET = "test-internal-secret";
  env.BETA_INVITE_REQUIRED = "true";
  env.OPEN_TRY = "true";
  env.MAIL_PROVIDER = "ses";
  env.SES_SANDBOX_MODE = undefined;
  app = await buildServer();
  await app.ready();
});

after(async () => {
  Object.assign(env, saved);
  await app?.close();
  if (made.length) {
    const orgIds = (await db.select({ id: memberships.organizationId }).from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId)).where(inArray(users.email, made))).map((r) => r.id);
    await db.delete(users).where(inArray(users.email, made));
    if (orgIds.length) await db.delete(organizations).where(inArray(organizations.id, orgIds));
  }
  await getRedis().quit().catch(() => {});
  mock.restoreAll();
  await closeQueues(); await closeRedis(); await closeDb();
});

const oauth = (email: string) => {
  made.push(email);
  return app.inject({ method: "POST", url: "/v1/auth/oauth", headers: { "x-rootmail-internal": "test-internal-secret" }, payload: { email, name: "OAuth Stranger", provider: "google", email_verified: true } });
};
const settle = () => new Promise((r) => setTimeout(r, 50));

describe("OAuth signup while our SES account is sandboxed", () => {
  it("asks Amazon to confirm a new Google/GitHub account's address, once, at creation", async () => {
    const email = `oauth-new-${stamp}@example.test`;
    const first = await oauth(email);
    assert.equal(first.statusCode, 201, first.body);
    await settle();
    assert.deepEqual(created.filter((e) => e === email), [email]);

    const again = await oauth(email);
    assert.equal(again.statusCode, 200, again.body);
    await settle();
    assert.deepEqual(created.filter((e) => e === email), [email], "signing in again asks nothing");
  });

  it("asks nothing once our SES account has production access", async () => {
    env.SES_SANDBOX_MODE = "false";
    try {
      const email = `oauth-prod-${stamp}@example.test`;
      const res = await oauth(email);
      assert.equal(res.statusCode, 201, res.body);
      await settle();
      assert.equal(created.includes(email), false);
    } finally {
      env.SES_SANDBOX_MODE = undefined;
    }
  });
});
