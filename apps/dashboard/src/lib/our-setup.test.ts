import assert from "node:assert/strict";
import { it } from "node:test";
import { dayRoom, ourSetup, ourSetupLimit, ourSetupToday } from "./our-setup";
import type { Billing } from "./types";

it("says what Rootmail's setup takes today, and nothing once it has no limit", () => {
  assert.equal(ourSetupLimit({ perDay: 25, confirmed: true }), "For now it sends up to 25 emails a day, to inboxes you've confirmed.");
  assert.equal(ourSetupLimit({ perDay: 25, confirmed: true }, "Rootmail's setup"), "For now Rootmail's setup sends up to 25 emails a day, to inboxes you've confirmed.");
  assert.equal(ourSetupLimit({ perDay: null, confirmed: true }), "For now it only sends to inboxes you've confirmed.");
  assert.equal(ourSetupLimit({ perDay: null, confirmed: false }), null);
  assert.equal(ourSetupLimit(ourSetup(null)), null);
});

it("the daily number is the one that stops the next email", () => {
  const at = (limits: object, usage: object) => ({ limits, usage }) as unknown as Billing;
  const u = { emails_today: 4, marketing_emails_today: 6, rootmail_today: 10 };
  const held = at({ rootmail_per_day: 25, emails_per_day: 25, marketing_emails_per_day: 25, daily_reason: "open_try" }, u);
  for (const kind of ["emails", "marketing"] as const) assert.deepEqual(dayRoom(held, kind), { used: 10, limit: 25, shared: true }, "both kinds share it");
  const own = at({ rootmail_per_day: 25, emails_per_day: null, marketing_emails_per_day: null, daily_reason: null }, u);
  assert.equal(dayRoom(own), null, "their own provider has none");
  assert.deepEqual(ourSetupToday(own), { used: 10, limit: 25 });
  const smtp = at({ rootmail_per_day: 25, emails_per_day: 500, marketing_emails_per_day: 500, daily_reason: "own_smtp" }, u);
  assert.deepEqual([dayRoom(smtp)?.used, dayRoom(smtp, "marketing")?.used], [4, 6]);
});
