import assert from "node:assert/strict";
import { test } from "node:test";
import { signupWords } from "./signup-words";

test("someone who is waiting is never told they're in, or that an email was sent", () => {
  const w = signupWords("waitlisted", { org: "Ada Labs", confirms: true });
  assert.equal(w.title, "Your place is saved");
  assert.match(w.body, /will follow/);
  assert.doesNotMatch(signupWords("waitlisted", { org: "Ada Labs", confirms: false }).body, /you're in|sent/i);
  assert.match(signupWords("confirm_sent", { org: "Ada Labs", confirms: true }).body, /just sent/);
});
