import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { closeQueues, closeRedis } from "@rootmail/core";
import { closeDb } from "@rootmail/db";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// Moving in from another provider: nothing they wrote down is lost, and nobody who left comes back.
let app: Awaited<ReturnType<typeof buildServer>>;
let me: Awaited<ReturnType<typeof testAccount>>;
before(async () => {
  me = await testAccount();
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
const importRows = async (entries: object[], list_id?: string) => {
  const res = await me.call(app, "POST", "/v1/imports/contacts", { permission_confirmed: true, entries, list_id });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const contact = async (email: string) => (await me.call(app, "GET", `/v1/contacts/${encodeURIComponent(email)}`));
const check = async (email: string) => (await me.call(app, "GET", `/v1/suppressions/check?email=${encodeURIComponent(email)}`)).body;

it("keeps names, tags and every other field", async () => {
  const done = await importRows([
    { email: "Mary@x.example", first_name: "Mary Ann", last_name: "Smith", tags: ["vip", " vip "], metadata: { plan: "pro" } },
    { email: "ada@x.example", name: "Ada Lovelace", status: "subscribed" },
  ]);
  assert.deepEqual([done.imported, done.suppressed, done.skipped, done.invalid], [2, 0, 0, 0]);
  const mary = (await contact("mary@x.example")).body;
  assert.deepEqual([mary.name, mary.tags, mary.metadata, mary.status], ["Mary Ann Smith", ["vip"], { plan: "pro", first_name: "Mary Ann", last_name: "Smith" }, "active"]);

  // A second file adds to what we hold and overwrites no name.
  const again = await importRows([{ email: "ada@x.example", name: "A. L.", tags: ["beta"], metadata: { city: "London" } }]);
  assert.deepEqual([again.imported, again.existing, again.updated], [0, 1, 1]);
  const ada = (await contact("ada@x.example")).body;
  assert.deepEqual([ada.name, ada.tags, ada.metadata], ["Ada Lovelace", ["beta"], { city: "London" }]);
});

it("puts anyone who left on the do-not-send list, never in the audience", async () => {
  const list = (await me.call(app, "POST", "/v1/lists", { name: "All" })).body;
  const done = await importRows(
    [
      { email: "left@x.example", status: "unsubscribed" },
      { email: "mailgun@x.example", status: false },
      { email: "bounced@x.example", status: "Bounced" },
      { email: "cleaned@x.example", status: "cleaned" },
      { email: "spam@x.example", status: "complained" },
      { email: "ada@x.example", status: "unsubscribed" },
      { email: "pending@x.example", status: "never_subscribed" },
      { email: "here@x.example", status: "Active" },
      // Twice in the file, and one of them says they left.
      { email: "twice@x.example" },
      { email: "twice@x.example", status: "unsubscribed" },
    ],
    list.id,
  );
  assert.deepEqual([done.imported, done.suppressed, done.skipped, done.added_to_list], [1, 7, 1, 1]);
  assert.deepEqual((await me.call(app, "GET", `/v1/lists/${list.id}/contacts`)).body.data.map((c: { email: string }) => c.email), ["here@x.example"]);
  for (const email of ["left", "mailgun", "bounced", "cleaned", "spam", "twice", "pending"]) {
    assert.equal((await contact(`${email}@x.example`)).status, 404, email);
  }
  assert.equal((await contact("ada@x.example")).body.status, "unsubscribed");
  assert.equal((await check("bounced@x.example")).suppressed, true);

  // Somebody on the list already doesn't come back as active when a later file forgets to say so.
  await importRows([{ email: "left@x.example", name: "Left" }]);
  assert.equal((await contact("left@x.example")).body.status, "unsubscribed");
});

it("takes the 25,000 rows it says it takes", async () => {
  const list = (await me.call(app, "POST", "/v1/lists", { name: "Big" })).body;
  const done = await importRows(Array.from({ length: 25_000 }, (_, i) => ({ email: `n${i}@big.example`, metadata: { i } })), list.id);
  assert.deepEqual([done.imported, done.added_to_list], [25_000, 25_000]);
  const gone = await me.call(app, "POST", "/v1/imports/suppressions", { entries: Array.from({ length: 25_000 }, (_, i) => ({ email: `s${i}@big.example` })) });
  assert.equal(gone.body.imported, 25_000);
});
