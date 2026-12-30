import assert from "node:assert/strict";
import { test } from "node:test";
import { byoEffective, byoOpenToAll, isPreByoConnection } from "./byo";

test("only the exact word opens it, and the global switch still wins", () => {
  assert.equal(byoOpenToAll("true", "k"), true);
  for (const v of [undefined, "", "TRUE", "1"]) assert.equal(byoOpenToAll(v, "k"), false);
  assert.equal(byoOpenToAll("true", ""), false);
  assert.equal(byoEffective(false, true, true), true);
  assert.equal(byoEffective(false, true, false), false);
  assert.equal(byoEffective(true, true, false), true);
  assert.equal(byoEffective(true, false, true), false);
});

test("a connection from before BYO keeps its old path until it is reconnected", () => {
  assert.equal(isPreByoConnection(false, { webhookToken: null }), true);
  assert.equal(isPreByoConnection(true, { webhookToken: null }), false);
  assert.equal(isPreByoConnection(false, { webhookToken: "t" }), false);
  assert.equal(isPreByoConnection(false, null), false);
});
