import assert from "node:assert/strict";
import { after, before, describe, it, mock } from "node:test";
import { SESv2Client } from "@aws-sdk/client-sesv2";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, getSystemMailQueue, hashPassword } from "@rootmail/core";
import { closeDb, db, organizations, users } from "@rootmail/db";
import { provisionAccount } from "../lib/auth";
import { buildServer } from "../server";

// Getting back in after forgetting a password, and letting a teammate in, both
// while Amazon only delivers to inboxes it has confirmed. No AWS is involved:
// every call is answered here, and mail is only queued.
const stamp = Date.now();
const at = (n: string) => `access-${n}-${stamp}@example.test`;
const [known, fresh, lapsed, nobody, mate, outsider] = ["known", "fresh", "lapsed", "nobody", "mate", "outsider"].map(at) as [string, string, string, string, string, string];
const identities = new Map<string, "SUCCESS" | "PENDING">([[known, "SUCCESS"], [lapsed, "PENDING"]]);
let writes: string[] = [];
const prev = { provider: env.MAIL_PROVIDER, sandbox: env.SES_SANDBOX_MODE, invite: env.BETA_INVITE_REQUIRED };
const accounts: Awaited<ReturnType<typeof provisionAccount>>[] = [];
let app: Awaited<ReturnType<typeof buildServer>>;

const call = async (method: "GET" | "POST", url: string, payload?: Record<string, unknown>, token?: string) => {
  const res = await app.inject({ method, url, headers: token ? { authorization: `Bearer ${token}` } : {}, payload });
  return { status: res.statusCode, body: res.json() as any };
};
const mailTo = async (email: string) =>
  (await getSystemMailQueue().getJobs(["waiting", "delayed", "prioritized", "paused"])).filter((j) => j?.data?.to === email);
async function until<T>(what: string, get: () => Promise<T | false | undefined>): Promise<T> {
  for (let i = 0; i < 60; i++) {
    const got = await get();
    if (got) return got;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error(`timed out waiting for ${what}`);
}
const settle = () => new Promise((r) => setTimeout(r, 300));
const login = async (email: string, password: string) => call("POST", "/v1/auth/login", { email, password });

before(async () => {
  env.MAIL_PROVIDER = "ses";
  env.SES_SANDBOX_MODE = "true";
  env.BETA_INVITE_REQUIRED = "false";
  mock.method(SESv2Client.prototype, "send", async (command: { constructor: { name: string }; input: { EmailIdentity: string } }) => {
    const name = command.input.EmailIdentity;
    if (command.constructor.name === "GetEmailIdentityCommand") {
      const status = identities.get(name);
      if (!status) throw Object.assign(new Error("none"), { name: "NotFoundException" });
      return { IdentityType: "EMAIL_ADDRESS", VerificationStatus: status, VerifiedForSendingStatus: status === "SUCCESS" };
    }
    if (command.constructor.name === "CreateEmailIdentityCommand") { writes.push(`create ${name}`); identities.set(name, "PENDING"); }
    if (command.constructor.name === "DeleteEmailIdentityCommand") { writes.push(`delete ${name}`); identities.delete(name); }
    return {};
  });
  for (const email of [known, fresh, lapsed]) accounts.push(await provisionAccount({ email, passwordHash: hashPassword("old-password-1"), betaInviteId: null, name: "A", organizationName: `Org ${email}` }));
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, accounts[0]!.user.id));
  app = await buildServer();
  await app.ready();
});
after(async () => {
  await app?.close();
  for (const email of [known, fresh, lapsed, mate, outsider]) for (const job of await mailTo(email)) await job.remove();
  for (const a of accounts) await db.delete(organizations).where(eq(organizations.id, a.organizationId));
  for (const a of accounts) await db.delete(users).where(eq(users.id, a.user.id));
  for (const email of [mate, outsider]) await db.delete(users).where(eq(users.email, email));
  mock.restoreAll();
  Object.assign(env, { MAIL_PROVIDER: prev.provider, SES_SANDBOX_MODE: prev.sandbox, BETA_INVITE_REQUIRED: prev.invite });
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("a forgotten password", () => {
  it("emails a link that sets a new one and signs every device out", async () => {
    const old = (await login(known, "old-password-1")).body.session_token;
    assert.deepEqual((await call("POST", "/v1/auth/forgot-password", { email: known })).body, { ok: true, confirm_first: true });
    const [job] = await until("the reset email", async () => { const m = (await mailTo(known)).filter((j) => /Reset/.test(j.data.subject)); return m.length ? m : false; });
    const link = /\/reset-password\?token=([^\s]+)/.exec(job!.data.text ?? "");
    assert.ok(link, "the email holds the link");
    assert.equal((await call("POST", "/v1/auth/reset-password", { token: decodeURIComponent(link[1]!), password: "new-password-2" })).status, 200);
    assert.equal((await login(known, "old-password-1")).status, 401);
    assert.equal((await login(known, "new-password-2")).status, 200);
    assert.equal((await call("GET", "/v1/auth/me", undefined, old)).status, 401);
  });

  it("asks Amazon to confirm an address we can't mail yet, instead of sending a link it would refuse", async () => {
    await call("POST", "/v1/auth/forgot-password", { email: fresh });
    await until("the confirmation request", async () => writes.includes(`create ${fresh}`));
    assert.equal((await mailTo(fresh)).length, 0);
    identities.set(fresh, "SUCCESS");
    await call("POST", "/v1/auth/forgot-password", { email: fresh });
    await until("the reset email", async () => (await mailTo(fresh)).length > 0);
  });

  it("sends a new confirmation when the old one has run out, once a day", async () => {
    for (let i = 0; i < 3; i++) await call("POST", "/v1/auth/forgot-password", { email: lapsed });
    await until("the new confirmation", async () => writes.includes(`create ${lapsed}`));
    await settle();
    assert.equal(writes.filter((w) => w === `create ${lapsed}`).length, 1);
  });

  it("answers the same for an address with no account, and asks nobody anything", async () => {
    assert.deepEqual((await call("POST", "/v1/auth/forgot-password", { email: nobody })).body, { ok: true, confirm_first: true });
    await settle();
    assert.ok(!writes.some((w) => w.endsWith(nobody)));
  });
});

describe("inviting a teammate", () => {
  let owner: string;
  let link: string;
  let id: string;

  it("gives the inviter the link when we can't email the address yet, and doesn't pretend it was sent", async () => {
    owner = (await login(known, "new-password-2")).body.session_token;
    const res = await call("POST", "/v1/invitations", { email: mate, role: "admin" }, owner);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.emailed, false);
    assert.equal((await mailTo(mate)).length, 0);
    link = res.body.token;
    id = res.body.id;
  });

  it("emails it when it can", async () => {
    identities.set(outsider, "SUCCESS");
    // Free holds few seats; this one is withdrawn again straight after.
    const res = await call("POST", "/v1/invitations", { email: outsider }, accounts[1] ? (await login(fresh, "old-password-1")).body.session_token : owner);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.emailed, true);
    assert.equal((await mailTo(outsider)).length, 1);
  });

  it("a new link replaces the old one", async () => {
    const res = await call("POST", `/v1/invitations/${id}/link`, {}, owner);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal((await call("POST", "/v1/invitations/preview", { token: link })).status, 404);
    link = res.body.token;
  });

  it("tells whoever opens the link who invited them and as whom, before they sign in", async () => {
    const { status, body } = await call("POST", "/v1/invitations/preview", { token: link });
    assert.equal(status, 200);
    assert.equal(body.email, mate);
    assert.equal(body.role, "admin");
    assert.equal(body.organization_name, `Org ${known}`);
    assert.equal((await call("POST", "/v1/invitations/preview", { token: "nope" })).status, 404);
  });

  it("lets a brand-new person sign up, join, and land in the team's workspace", async () => {
    const signed = await call("POST", "/v1/auth/signup", { email: mate, password: "mates-password-1" });
    assert.equal(signed.status, 201, JSON.stringify(signed.body));
    const token = signed.body.session_token;
    const joined = await call("POST", "/v1/invitations/accept", { token: link }, token);
    assert.equal(joined.status, 200, JSON.stringify(joined.body));
    assert.equal(joined.body.workspace_id, accounts[0]!.production.id);
    await call("POST", "/v1/auth/active-workspace", { workspace_id: joined.body.workspace_id }, token);
    const me = await call("GET", "/v1/auth/me", undefined, token);
    assert.equal(me.body.active_workspace.organization.name, `Org ${known}`);
    assert.equal(new Set(me.body.workspaces.map((w: any) => w.organization.id)).size, 2);
    assert.equal((await call("GET", "/v1/messages", undefined, token)).status, 200);
    assert.equal((await call("POST", "/v1/invitations/preview", { token: link })).status, 404);
    const own = me.body.workspaces.find((w: any) => w.organization.id !== accounts[0]!.organizationId).organization.id;
    await db.delete(organizations).where(eq(organizations.id, own));
  });
});

describe("who can hand out a place", () => {
  let owner: string;
  let admin: string;
  const members = async () => (await call("GET", "/v1/members", undefined, owner)).body.members as { id: string; email: string; role: string }[];
  const patch = async (id: string, payload: Record<string, unknown>, token: string) =>
    (await app.inject({ method: "PATCH", url: `/v1/members/${id}`, headers: { authorization: `Bearer ${token}` }, payload })).statusCode;
  const remove = async (id: string, token: string) =>
    (await app.inject({ method: "DELETE", url: `/v1/members/${id}`, headers: { authorization: `Bearer ${token}` } })).statusCode;

  before(async () => {
    owner = (await login(known, "new-password-2")).body.session_token;
    admin = (await login(mate, "mates-password-1")).body.session_token;
    await call("POST", "/v1/auth/active-workspace", { workspace_id: accounts[0]!.production.id }, admin);
  });

  it("an admin can't make themselves an owner, or touch the one there is", async () => {
    const list = await members();
    const me = list.find((m) => m.email === mate)!;
    const boss = list.find((m) => m.email === known)!;
    assert.equal(await patch(me.id, { role: "owner" }, admin), 403);
    assert.equal(await patch(boss.id, { role: "member" }, admin), 403);
    assert.equal(await remove(boss.id, admin), 403);
    assert.equal((await call("POST", "/v1/invitations", { email: at("plant"), role: "owner" }, admin)).status, 403);
    assert.deepEqual((await members()).map((m) => m.role).sort(), ["admin", "owner"]);
  });

  it("an owner can, and nobody already there is invited twice", async () => {
    const me = (await members()).find((m) => m.email === mate)!;
    assert.equal(await patch(me.id, { role: "member" }, owner), 200);
    assert.equal(await patch(me.id, { role: "owner" }, owner), 200);
    assert.equal((await call("POST", "/v1/invitations", { email: mate }, owner)).status, 409);
  });
});
