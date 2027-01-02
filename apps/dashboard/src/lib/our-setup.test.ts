import assert from "node:assert/strict";
import { it } from "node:test";
import { ourSetup, ourSetupLimit } from "./our-setup";

it("says what Rootmail's setup takes today, and nothing once it has no limit", () => {
  assert.equal(ourSetupLimit({ perDay: 3, confirmed: true }), "For now it sends up to 3 emails a day, to inboxes you've confirmed.");
  assert.equal(ourSetupLimit({ perDay: 3, confirmed: true }, "Rootmail's setup"), "For now Rootmail's setup sends up to 3 emails a day, to inboxes you've confirmed.");
  assert.equal(ourSetupLimit({ perDay: null, confirmed: true }), "For now it only sends to inboxes you've confirmed.");
  assert.equal(ourSetupLimit({ perDay: null, confirmed: false }), null);
  assert.equal(ourSetupLimit(ourSetup(null)), null);
});
