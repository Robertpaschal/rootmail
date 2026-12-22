import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { signupHrefFor, signupIsOpen } from "./signup-door";

const SIGNUP = "https://app.rootmail.io/signup";

describe("signupIsOpen", () => {
  it("is open when the beta has ended", () => assert.equal(signupIsOpen({ closed: false }), true));
  it("is open while closed if open try-out is on", () => assert.equal(signupIsOpen({ closed: true, open_try: true }), true));
  it("is shut while closed with open try-out off", () => assert.equal(signupIsOpen({ closed: true, open_try: false }), false));
  it("is unknown when the status is missing or malformed", () => {
    assert.equal(signupIsOpen(null), null);
    assert.equal(signupIsOpen({}), null);
    assert.equal(signupIsOpen({ closed: "no" }), null);
  });
});

describe("signupHrefFor", () => {
  it("sends visitors to signup once the API takes codeless accounts", () => {
    assert.equal(signupHrefFor({ closed: true, open_try: true }, "/beta", SIGNUP), SIGNUP);
  });
  it("sends visitors to the waitlist while a code is required, whatever the build said", () => {
    assert.equal(signupHrefFor({ closed: true, open_try: false }, SIGNUP, SIGNUP), "/beta");
  });
  it("keeps the build's choice when the API can't be read", () => {
    assert.equal(signupHrefFor(null, "/beta", SIGNUP), "/beta");
    assert.equal(signupHrefFor(null, SIGNUP, SIGNUP), SIGNUP);
  });
});
