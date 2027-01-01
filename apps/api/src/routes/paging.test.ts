import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { sql } from "drizzle-orm";
import { closeQueues, closeRedis } from "@rootmail/core";
import {
  apiKeys, campaigns, closeDb, contacts, db, listContacts, lists, messages, senderIdentities, sequenceEnrollments, sequences,
  subTenants, suppressions, templates, threads, verifiedRecipients, webhookDeliveries, webhookEndpoints,
} from "@rootmail/db";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

/** Every list pages the same way, and nothing is skipped or repeated on the way through. */
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
const N = 7;
const id = (kind: string, i: number) => `${kind}_${i}_${me.ws}`;
const many = <T>(f: (i: number) => T) => Array.from({ length: N }, (_, i) => f(i));
/** Microseconds apart, several to a millisecond: what a bulk insert leaves behind. */
const at = (i: number) => sql`${"2026-10-01T00:00:00.000Z"}::timestamptz + ${`${Math.floor(i / 2) * 300} microseconds`}::interval` as never;

before(async () => {
  me = await testAccount();
  const ws = { workspaceId: me.ws };
  await db.insert(messages).values(many((i) => ({ ...ws, id: id("msg", i), toEmail: `p${i}@x.example`, fromEmail: "a@x.example", subject: "s", status: "delivered" as const, createdAt: at(i) })));
  await db.insert(templates).values(many((i) => ({ ...ws, id: id("tpl", i), name: "t", slug: `t${i}`, subject: "s", html: "<p>h</p>", createdAt: at(i) })));
  await db.insert(contacts).values(many((i) => ({ ...ws, id: id("cnt", i), email: `p${i}@x.example`, tags: ["vip"], createdAt: at(i) })));
  await db.insert(lists).values([
    ...many((i) => ({ ...ws, id: id("lst", i), name: `l${i}`, createdAt: at(i) })),
    { ...ws, id: id("rule", 0), name: "rule", filter: { conditions: [{ field: "tag", op: "eq", value: "vip" }] }, createdAt: sql`'2026-09-01'::timestamptz` as never },
  ]);
  await db.insert(listContacts).values(many((i) => ({ id: id("lct", i), listId: id("lst", 0), contactId: id("cnt", i), createdAt: at(i) })));
  await db.insert(campaigns).values(many((i) => ({ ...ws, id: id("cmp", i), name: "c", listId: id("lst", 0), templateId: id("tpl", 0), createdAt: at(i) })));
  await db.insert(sequences).values(many((i) => ({ ...ws, id: id("seq", i), name: "s", createdAt: at(i) })));
  await db.insert(sequenceEnrollments).values(many((i) => ({ ...ws, id: id("enr", i), sequenceId: id("seq", 0), email: `p${i}@x.example`, nextRunAt: new Date(), status: "completed" as const, createdAt: at(i) })));
  await db.insert(threads).values(many((i) => ({ ...ws, id: id("thr", i), contactEmail: `p${i}@x.example`, subject: "s", lastMessageAt: at(i) })));
  await db.insert(webhookEndpoints).values(many((i) => ({ ...ws, id: id("whe", i), url: "https://x.example", secret: "s", events: ["*"], createdAt: at(i) })));
  await db.insert(webhookDeliveries).values(many((i) => ({ id: id("whd", i), endpointId: id("whe", 0), event: "message.sent", status: "success", createdAt: at(i) })));
  await db.insert(subTenants).values(many((i) => ({ ...ws, id: id("tnt", i), name: "c", sendingDomain: `c${i}-${me.ws.replace("_", "")}.example`, verificationToken: "v", dkimSelector: "r", dkimPublicKey: "k", dkimPrivateKey: "k", createdAt: at(i) })));
  await db.insert(senderIdentities).values(many((i) => ({ id: id("sid", i), organizationId: me.org, email: `s${i}@${me.ws.replace("_", "")}.example`, createdAt: at(i) })));
  await db.insert(suppressions).values(many((i) => ({ ...ws, id: id("sup", i), email: `gone${i}@x.example`, reason: "bounce" as const, createdAt: at(i) })));
  await db.insert(verifiedRecipients).values(many((i) => ({ ...ws, id: id("vrc", i), email: `t${i}@x.example`, status: "verified" as const, createdAt: at(i) })));
  await db.insert(apiKeys).values(many((i) => ({ ...ws, id: id("key", i), name: "k", prefix: "rm_test", last4: "0000", keyHash: id("hash", i), mode: "test" as const, createdAt: at(i) })));
  app = await buildServer();
  await app.ready();
});
after(async () => {
  await app.close();
  await me.remove();
  await closeQueues();
  await closeRedis();
  await closeDb();
});

const LISTS: [name: string, path: () => string, total?: number][] = [
  ["messages", () => "/v1/messages"],
  ["templates", () => "/v1/templates"],
  ["contacts", () => "/v1/contacts"],
  ["lists", () => "/v1/lists", N + 1],
  ["a list's people", () => `/v1/lists/${id("lst", 0)}/contacts`],
  ["a rule's people", () => `/v1/lists/${id("rule", 0)}/contacts`],
  ["campaigns", () => "/v1/campaigns"],
  ["a campaign's copies", () => `/v1/campaigns/${id("cmp", 0)}/preview`],
  ["sequences", () => "/v1/sequences"],
  ["enrollments", () => `/v1/sequences/${id("seq", 0)}/enrollments`],
  ["threads", () => "/v1/threads"],
  ["webhook endpoints", () => "/v1/webhook-endpoints"],
  ["webhook deliveries", () => `/v1/webhook-endpoints/${id("whe", 0)}/deliveries`],
  ["clients", () => "/v1/sub-tenants"],
  ["senders", () => "/v1/senders"],
  ["suppressions", () => "/v1/suppressions"],
  ["test inboxes", () => "/v1/testing/recipients"],
  ["API keys", () => "/v1/api-keys", N + 1],
];

for (const [name, path, total = N] of LISTS) {
  it(`${name}: three at a time reaches every row once`, async () => {
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let turn = 0; turn < 10; turn++) {
      const { status, body }: { status: number; body: any } = await me.call(app, "GET", `${path()}?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
      assert.equal(status, 200, JSON.stringify(body));
      assert.ok(body.data.length <= 3);
      seen.push(...body.data.map((r: { id?: string; email: string }) => r.id ?? r.email));
      assert.equal(body.has_more, body.next_cursor !== null);
      cursor = body.next_cursor;
      if (!cursor) break;
    }
    assert.equal(seen.length, total);
    assert.equal(new Set(seen).size, total);
  });
}

it("is newest first, and a row added mid-way shifts nothing", async () => {
  const first = (await me.call(app, "GET", "/v1/messages?limit=4")).body;
  assert.equal(first.data[0].id, id("msg", 6));
  await db.insert(messages).values({ id: id("msg", 99), workspaceId: me.ws, toEmail: "new@x.example", fromEmail: "a@x.example", subject: "s", status: "delivered" });
  // The row the cursor points at can go too: it marks a place, not a row.
  await db.delete(messages).where(sql`${messages.id} = ${first.data[3].id}`);
  const second = (await me.call(app, "GET", `/v1/messages?limit=4&cursor=${first.next_cursor}`)).body;
  assert.equal(second.data.length, 3);
  assert.equal(second.has_more, false);
});

it("refuses a cursor it didn't give, and a limit out of range", async () => {
  const bad = await me.call(app, "GET", "/v1/messages?cursor=msg_1");
  assert.equal(bad.status, 400);
  assert.match(bad.body.error.message, /cursor isn't valid/);
  assert.equal((await me.call(app, "GET", "/v1/templates?limit=101")).status, 422);
});
