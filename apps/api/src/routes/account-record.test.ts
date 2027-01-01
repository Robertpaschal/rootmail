import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { eq } from "drizzle-orm";
import { closeQueues, closeRedis, newId } from "@rootmail/core";
import { auditEntries, closeDb, contacts, db, listContacts, lists, messages, organizations, subTenants, suppressions, templates, threadMessages, threads, users } from "@rootmail/db";
import { createSession, provisionAccount } from "../lib/auth";
import { buildServer } from "../server";
import { exportedColumns } from "./account-record";

// "The record stays yours" is only true if all of it comes out in one go, and
// none of anybody else's does.
const stamp = Date.now();
let app: Awaited<ReturnType<typeof buildServer>>;
let mine: Awaited<ReturnType<typeof provisionAccount>>;
let other: Awaited<ReturnType<typeof provisionAccount>>;
let token: string;
const PRINT = `hmac-sha256:${"ab12".repeat(16)}`;
const clientId = newId("subTenant");

async function seed(a: typeof mine, n: number, tenant: string | null) {
  const ws = a.production.id;
  const people = Array.from({ length: n }, (_, i) => ({ id: newId("contact"), workspaceId: ws, subTenantId: tenant, email: `p${i}-${ws}@example.test`, name: `P${i}` }));
  const mail = people.map((p, i) => ({ id: newId("message"), workspaceId: ws, subTenantId: tenant, toEmail: p.email, fromEmail: "a@example.test", subject: `Mail ${i}`, renderedHtml: `<p>${i}</p>`, status: "delivered" as const }));
  await db.insert(contacts).values(people);
  await db.insert(messages).values(mail);
  await db.insert(auditEntries).values(mail.flatMap((m) => [
    { id: newId("audit"), workspaceId: ws, messageId: m.id, event: "sent" as const },
    { id: newId("audit"), workspaceId: ws, messageId: m.id, event: "delivered" as const },
  ]));
  const list = { id: newId("list"), workspaceId: ws, subTenantId: tenant, name: "Everyone" };
  await db.insert(lists).values(list);
  await db.insert(listContacts).values(people.map((p) => ({ id: newId("listContact"), listId: list.id, contactId: p.id })));
  await db.insert(suppressions).values({ id: newId("suppression"), workspaceId: ws, subTenantId: tenant, email: `gone-${ws}@example.test`, reason: "unsubscribe" });
  await db.insert(templates).values({ id: newId("template"), workspaceId: ws, subTenantId: tenant, name: "Welcome", slug: `welcome-${tenant ? "client-" : ""}${stamp}`, subject: "Hi", html: "<p>Hi</p>" });
  const thread = { id: newId("thread"), workspaceId: ws, subTenantId: tenant, contactEmail: people[0]!.email, subject: "Re: Mail 0" };
  await db.insert(threads).values(thread);
  await db.insert(threadMessages).values({ id: newId("threadMessage"), threadId: thread.id, direction: "inbound", fromEmail: people[0]!.email, toEmail: "a@example.test", bodyText: "Could I come later?" });
}
const fetchRecord = (headers: Record<string, string> = {}) =>
  app.inject({ method: "GET", url: "/v1/account/record", headers: { authorization: `Bearer ${token}`, ...headers } });

before(async () => {
  mine = await provisionAccount({ email: `rec-${stamp}@example.test`, passwordHash: null, betaInviteId: "local-test-invite", name: "Mine" });
  other = await provisionAccount({ email: `rec-other-${stamp}@example.test`, passwordHash: null, betaInviteId: "local-test-invite", name: "Other" });
  await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, mine.user.id));
  await db.insert(subTenants).values({
    id: clientId, workspaceId: mine.production.id, name: "Bloom", sendingDomain: `bloom-${stamp}.example.test`,
    verificationToken: "SECRET-verify", dkimSelector: "rm1", dkimPublicKey: "pub", dkimPrivateKey: "SECRET-dkim",
  });
  // More than one page, so nothing is lost at the seam.
  await seed(mine, 1203, null);
  await seed(other, 3, null);
  await db.insert(messages).values({
    id: newId("message"), workspaceId: mine.production.id, toEmail: "z@example.test", fromEmail: "a@example.test", subject: "Authentication email",
    authExpiresAt: new Date(), authRequestFingerprint: PRINT, status: "sent",
  });
  token = (await createSession(mine.user.id, mine.production.id)).token;
  app = await buildServer();
  await app.ready();
});
after(async () => {
  await app.close();
  for (const a of [mine, other]) await db.delete(organizations).where(eq(organizations.id, a.organizationId));
  await closeQueues();
  await closeRedis();
  await closeDb();
});

describe("the whole record in one download", () => {
  it("holds every person, email, event and reply, across pages", async () => {
    const res = await fetchRecord();
    assert.equal(res.statusCode, 200);
    assert.match(String(res.headers["content-disposition"]), /rootmail-record-.*\.ndjson/);
    const rows = res.body.trim().split("\n").map((l) => JSON.parse(l) as any);
    const of = (o: string) => rows.filter((r) => r.object === o);
    assert.equal(new Set(of("contact").filter((c) => c.email.endsWith(`-${mine.production.id}@example.test`)).map((c) => c.id)).size, 1203);
    assert.equal(of("message").filter((m) => /^Mail |^Authentication/.test(m.subject)).length, 1204);
    const one = of("message").find((m) => m.subject === "Mail 7");
    assert.equal(one.rendered_html, "<p>7</p>");
    assert.deepEqual(one.events.map((e: any) => e.event).sort(), ["delivered", "sent"]);
    assert.equal(of("list").find((l) => l.name === "Everyone").contact_ids.length, 1203);
    assert.ok(of("suppression").some((x) => x.email === `gone-${mine.production.id}@example.test`));
    assert.equal(of("template").find((t) => t.slug === `welcome-${stamp}`).html, "<p>Hi</p>");
    assert.equal(of("conversation").find((c) => c.subject === "Re: Mail 0").messages[0].body_text, "Could I come later?");
    const end = rows.at(-1);
    assert.equal(end.object, "end");
    assert.equal(end.counts.message, rows.filter((r) => r.object === "message").length);
  });

  it("gives out no secret, and nothing of another account's", async () => {
    const { body } = await fetchRecord();
    assert.ok(!body.includes("SECRET-"), "a key or token got out");
    assert.ok(!body.includes(PRINT) && !body.includes("fingerprint"), "a sign-in fingerprint got out");
    assert.ok(!body.includes(other.production.id), "another account's rows got out");
  });

  it("is for the whole account, never through one client", async () => {
    const res = await fetchRecord({ "x-rootmail-subtenant": clientId });
    assert.equal(res.statusCode, 403);
  });

  it("gives one client's record to hand over, with nothing of the platform's", async () => {
    await seed(mine, 4, clientId);
    const res = await app.inject({ method: "GET", url: `/v1/sub-tenants/${clientId}/record`, headers: { authorization: `Bearer ${token}` } });
    assert.equal(res.statusCode, 200);
    assert.match(String(res.headers["content-disposition"]), /rootmail-record-bloom-/);
    const rows = res.body.trim().split("\n").map((l) => JSON.parse(l) as any);
    const end = rows.pop();
    assert.ok(rows.length > 8);
    for (const r of rows) assert.equal(r.object === "client" ? r.id : r.sub_tenant_id, clientId, r.object);
    assert.equal(end.counts.client, 1);
    assert.equal(end.counts.contact, 4);
    assert.ok(end.counts.message >= 4 && end.counts.conversation >= 1 && !end.counts.workspace);
    assert.ok(!res.body.includes("SECRET-"));
    const theirs = { authorization: `Bearer ${(await createSession(other.user.id, other.production.id)).token}` };
    assert.equal((await app.inject({ method: "GET", url: `/v1/sub-tenants/${clientId}/record`, headers: theirs })).statusCode, 404);
  });

  it("fails when a new column looks like a secret", () => {
    for (const [object, cols] of Object.entries(exportedColumns())) {
      const risky = cols.filter((c) => /secret|private|token|password|credential|fingerprint/i.test(c));
      assert.deepEqual(risky, [], `${object}: add these to KEPT_BACK or show they're safe`);
    }
  });
});
