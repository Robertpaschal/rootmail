import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, env, getSystemMailQueue, newId } from "@rootmail/core";
import { closeDb, db, messages, organizations, staffUsers, subTenants, users, type Workspace, workspaces } from "@rootmail/db";
import { createStaffSession } from "../lib/admin-auth";
import { createSession, provisionAccount } from "../lib/auth";
import { buildServer } from "../server";
import { processSend } from "../../../worker/src/pipeline";
import { evaluateWorkspace } from "../../../worker/src/workspace-reputation";

// "One customer's bad list can't stop the rest." Counted in the account's own
// numbers, a client's bounces used to stop the whole platform, with no way back.
const stamp = Date.now();
const email = `pause-${stamp}@example.test`;
let app: Awaited<ReturnType<typeof buildServer>>;
let a: Awaited<ReturnType<typeof provisionAccount>>;
let auth: { authorization: string };
let staff: { authorization: string };
let staffId: string;
let bad: string;
let good: string;

const call = async (method: "GET" | "POST", url: string, payload?: Record<string, unknown>, headers: Record<string, string> = auth) => {
  const res = await app.inject({ method, url, headers, payload });
  return { status: res.statusCode, body: res.json() as any };
};
const ws = async (): Promise<Workspace> => (await db.select().from(workspaces).where(eq(workspaces.id, a.production.id)))[0]!;
async function outcomes(subTenantId: string | null, delivered: number, bounced: number, complained = 0) {
  const row = (status: "delivered" | "bounced" | "complained") => ({
    id: newId("message"), workspaceId: a.production.id, subTenantId, toEmail: "x@example.test", fromEmail: "s@example.test", subject: "s", status, sandbox: false,
  });
  await db.insert(messages).values([
    ...Array.from({ length: delivered }, () => row("delivered")),
    ...Array.from({ length: bounced }, () => row("bounced")),
    ...Array.from({ length: complained }, () => row("complained")),
  ]);
}
const clearMail = () => db.delete(messages).where(eq(messages.workspaceId, a.production.id));
async function runQueued(subTenantId: string | null) {
  const id = newId("message");
  await db.insert(messages).values({ id, workspaceId: a.production.id, subTenantId, toEmail: "x@example.test", fromEmail: "s@example.test", subject: "s", status: "queued", renderedHtml: "<p>x</p>", renderedText: "x" });
  await processSend({ messageId: id, workspaceId: a.production.id }).catch(() => undefined);
  return (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
}

before(async () => {
  env.MAIL_PROVIDER = "mock";
  a = await provisionAccount({ email, passwordHash: null, betaInviteId: "local-test-invite", name: "Pause" });
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, a.user.id));
  auth = { authorization: `Bearer ${(await createSession(a.user.id, a.production.id)).token}` };
  staffId = newId("staffUser");
  await db.insert(staffUsers).values({ id: staffId, email: `pause-staff-${stamp}@example.test`, role: "superadmin", passwordHash: "x" });
  staff = { authorization: `Bearer ${(await createStaffSession(staffId)).token}` };
  [bad, good] = [newId("subTenant"), newId("subTenant")];
  await db.insert(subTenants).values(
    [bad, good].map((id, i) => ({ id, workspaceId: a.production.id, name: i ? "Good" : "Bad", sendingDomain: `c${i}-${stamp}.example`, status: "verified" as const, verifiedAt: new Date(), verificationToken: "t", dkimSelector: "rm", dkimPublicKey: "k", dkimPrivateKey: "k" })),
  );
  app = await buildServer();
  await app.ready();
});
after(async () => {
  await app?.close();
  await db.delete(organizations).where(eq(organizations.id, a.organizationId));
  await db.delete(users).where(eq(users.id, a.user.id));
  await db.delete(staffUsers).where(eq(staffUsers.id, staffId));
  for (const job of await getSystemMailQueue().getJobs(["waiting", "delayed", "prioritized", "paused"])) if (job?.data?.to === email) await job.remove();
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("a client's bad list", () => {
  it("never stops the account it belongs to", async () => {
    await outcomes(bad, 20, 30, 10);
    await outcomes(null, 40, 0);
    await evaluateWorkspace(await ws());
    assert.equal((await ws()).reputationState, "ok");
  });
});

describe("a client that was removed", () => {
  it("doesn't leave its bounces on the account", async () => {
    await clearMail();
    await outcomes(good, 10, 30);
    await outcomes(null, 40, 0);
    const res = await app.inject({ method: "DELETE", url: `/v1/sub-tenants/${good}`, headers: auth });
    assert.equal(res.statusCode, 200);
    await evaluateWorkspace(await ws());
    assert.equal((await ws()).reputationState, "ok");
    good = newId("subTenant");
    await db.insert(subTenants).values({ id: good, workspaceId: a.production.id, name: "Good", sendingDomain: `again-${stamp}.example`, status: "verified", verifiedAt: new Date(), verificationToken: "t", dkimSelector: "rm", dkimPublicKey: "k", dkimPrivateKey: "k" });
  });
});

describe("the account's own bad list", () => {
  it("one complaint in forty is not enough to stop it", async () => {
    await clearMail();
    await outcomes(null, 39, 0, 1);
    await evaluateWorkspace(await ws());
    assert.equal((await ws()).reputationState, "warn");
  });

  it("stops the account's own mail, says so when asked to send, and leaves its clients sending", async () => {
    await clearMail();
    await outcomes(null, 30, 10);
    await evaluateWorkspace(await ws());
    assert.equal((await ws()).reputationState, "paused");

    const refused = await call("POST", "/v1/messages", { to: email, subject: "Hi", html: "<p>x</p>" });
    assert.equal(refused.status, 400);
    assert.match(refused.body.error.message, /Your own sending is paused\..*Your clients aren't affected/s);

    const mine = await runQueued(null);
    assert.equal(mine.status, "failed");
    assert.match(mine.error ?? "", /Your own sending is paused/);
    assert.doesNotMatch((await runQueued(good)).error ?? "", /paused/);

    const me = await call("GET", "/v1/auth/me");
    assert.equal(me.body.active_workspace.reputation.state, "paused");
    assert.match(me.body.active_workspace.reputation.reason, /%/);
  });

  it("can be started again, and isn't stopped again for the same mail", async () => {
    const res = await call("POST", `/v1/workspaces/${a.production.id}/resume`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.reputation, { state: "ok", reason: null });
    await evaluateWorkspace(await ws());
    assert.equal((await ws()).reputationState, "ok");
    assert.equal((await call("POST", `/v1/workspaces/${a.production.id}/resume`)).status, 400);
  });

  it("a third time in a month is for support, and support can lift it", async () => {
    const pause = () => db.update(workspaces).set({ reputationState: "paused", reputationReason: "r" }).where(eq(workspaces.id, a.production.id));
    await pause();
    assert.equal((await call("POST", `/v1/workspaces/${a.production.id}/resume`)).status, 200);
    await pause();
    const third = await call("POST", `/v1/workspaces/${a.production.id}/resume`);
    assert.equal(third.status, 400);
    assert.match(third.body.error.message, /Contact support/);
    assert.equal((await call("POST", `/v1/admin/workspaces/${a.production.id}/resume`, undefined, staff)).status, 200);
    assert.equal((await ws()).reputationState, "ok");
  });

  it("belongs to the account: nobody else can start it", async () => {
    const other = await provisionAccount({ email: `pause-other-${stamp}@example.test`, passwordHash: null, betaInviteId: "local-test-invite" });
    const theirs = { authorization: `Bearer ${(await createSession(other.user.id, other.production.id)).token}` };
    assert.equal((await call("POST", `/v1/workspaces/${a.production.id}/resume`, undefined, theirs)).status, 404);
    await db.delete(organizations).where(eq(organizations.id, other.organizationId));
    await db.delete(users).where(eq(users.id, other.user.id));
  });
});
