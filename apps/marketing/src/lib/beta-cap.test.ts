import assert from "node:assert/strict";
import { test } from "node:test";
import { betaSendCap } from "./beta-cap";

test("no beta, no line", () => {
  assert.equal(betaSendCap(undefined), null);
  assert.equal(betaSendCap({ active: false, daily_send_cap: 12 }), null);
});

test("closed beta quotes the invited cap", () => {
  assert.deepEqual(betaSendCap({ active: true, daily_send_cap: 12 }), { cap: 12, open: false });
  assert.deepEqual(betaSendCap({ active: true, daily_send_cap: 12, open_try_daily_send_cap: null }), { cap: 12, open: false });
});

test("open signup in the sandbox quotes the smaller open-try cap", () => {
  assert.deepEqual(betaSendCap({ active: true, daily_send_cap: 12, open_try_daily_send_cap: 3 }), { cap: 3, open: true });
});
