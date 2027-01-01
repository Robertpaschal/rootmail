import assert from "node:assert/strict";
import { test } from "node:test";
import { keepTyped, keepTypedOnReset } from "./keep-typed";

test("a marked form is not emptied, and any other still is", () => {
  const heard: ((e: unknown) => void)[] = [];
  const page = {
    addEventListener: (type: string, fn: (e: unknown) => void, capture: boolean) => {
      assert.deepEqual([type, capture], ["reset", true]);
      heard.push(fn);
    },
    removeEventListener: () => void heard.pop(),
  };
  const held = (attrs: object) => {
    let stopped = false;
    for (const fn of heard) fn({ target: { hasAttribute: (n: string) => n in attrs }, preventDefault: () => (stopped = true) });
    return stopped;
  };
  const off = keepTypedOnReset(page as unknown as Document);
  assert.equal(held(keepTyped), true);
  assert.equal(held({}), false);
  off();
  assert.equal(held(keepTyped), false);
});
