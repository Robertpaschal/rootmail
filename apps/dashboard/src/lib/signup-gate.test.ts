import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signupGateFrom } from "./signup-gate";

const gate = (s: Parameters<typeof signupGateFrom>[0]) => signupGateFrom(s).inviteRequired;

describe("signupGateFrom", () => {
  it("needs a code while the beta is closed and open try-out is off", () => {
    assert.equal(gate({ closed: true, open_try: false }), true);
  });
  it("needs no code once open try-out is on, even while closed", () => {
    assert.equal(gate({ closed: true, open_try: true }), false);
  });
  it("needs no code once the beta is no longer closed", () => {
    assert.equal(gate({ closed: false, open_try: false }), false);
  });
  it("keeps the closed copy when the status cannot be read or is malformed", () => {
    assert.deepEqual(signupGateFrom(null), { inviteRequired: true, amazonEmail: "required" });
    assert.equal(gate({}), true);
    assert.equal(gate({ closed: "no", open_try: "yes" }), true);
  });
});

describe("the Amazon email note", () => {
  it("says it is required while our own mail is on the sandboxed SES account", () => {
    assert.equal(signupGateFrom({ platform_mail_sandboxed: true, own_route_sandboxed: true }).amazonEmail, "required");
  });
  it("keeps the required note for an API that does not say", () => {
    assert.equal(signupGateFrom({ closed: true, open_try: true }).amazonEmail, "required");
  });
  it("says it is optional once our mail leaves another way but customer mail is still sandboxed", () => {
    assert.equal(signupGateFrom({ platform_mail_sandboxed: false, own_route_sandboxed: true }).amazonEmail, "optional");
  });
  it("shows nothing once neither is sandboxed", () => {
    assert.equal(signupGateFrom({ platform_mail_sandboxed: false, own_route_sandboxed: false }).amazonEmail, null);
  });
});
