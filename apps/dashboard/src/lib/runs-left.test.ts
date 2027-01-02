import assert from "node:assert/strict";
import { test } from "node:test";
import { runsLeft } from "./runs-left";
import type { Billing } from "./types";

const day = (limit: number | null, sent: number) =>
  ({ limits: { emails_per_day: limit, rootmail_per_day: limit, daily_reason: limit === null ? null : "open_try" }, usage: { emails_today: 0, rootmail_today: sent } }) as unknown as Billing;

test("a practice send says it comes out of today's emails", () => {
  assert.match(runsLeft(day(3, 1), false)!.text, /one of your 3 for today. 2 left/);
  assert.equal(runsLeft(day(3, 1), false)!.none, false);
});

test("with none left it says when there are more", () => {
  const r = runsLeft(day(3, 5), false)!;
  assert.equal(r.none, true);
  assert.match(r.text, /all 3 for today/);
});

test("no daily number, nothing to say, and the sandbox has its own", () => {
  assert.equal(runsLeft(day(null, 9), false), null);
  assert.equal(runsLeft(null, false), null);
  assert.match(runsLeft(day(3, 3), true)!.text, /free, up to 50/);
});
