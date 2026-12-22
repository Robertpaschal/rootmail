import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signupGateFrom } from "./signup-gate";

describe("signupGateFrom", () => {
  it("needs a code while the beta is closed and open try-out is off", () => {
    assert.deepEqual(signupGateFrom({ closed: true, open_try: false }), { inviteRequired: true });
  });
  it("needs no code once open try-out is on, even while closed", () => {
    assert.deepEqual(signupGateFrom({ closed: true, open_try: true }), { inviteRequired: false });
  });
  it("needs no code once the beta is no longer closed", () => {
    assert.deepEqual(signupGateFrom({ closed: false, open_try: false }), { inviteRequired: false });
  });
  it("keeps the closed copy when the status cannot be read or is malformed", () => {
    assert.deepEqual(signupGateFrom(null), { inviteRequired: true });
    assert.deepEqual(signupGateFrom({}), { inviteRequired: true });
    assert.deepEqual(signupGateFrom({ closed: "no", open_try: "yes" }), { inviteRequired: true });
  });
});
