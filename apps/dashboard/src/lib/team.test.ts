import assert from "node:assert/strict";
import { test } from "node:test";
import { PERMISSIONS } from "@rootmail/core/constants";
import { PERMISSION_NAME, canManage, readRole } from "./team";

const owner = { user_id: "u_owner", role: "owner" };
const admin = { user_id: "u_admin", role: "admin" };
const member = { user_id: "u_member", role: "member" };
const team = [owner, admin, member];

test("nobody changes their own role or takes themselves off the team", () => {
  for (const m of team) assert.equal(canManage(m.user_id, m, team), false);
});

test("an owner is changed only by another owner", () => {
  assert.equal(canManage("u_admin", owner, team), false);
  assert.equal(canManage("u_second", owner, [...team, { user_id: "u_second", role: "owner" }]), true);
  assert.equal(canManage("u_admin", member, team), true);
});

test("a built-in role clears a custom one, and a custom one sits on member", () => {
  assert.deepEqual(readRole("admin"), { role: "admin", custom_role_id: null });
  assert.deepEqual(readRole("custom:role_1"), { role: "member", custom_role_id: "role_1" });
  assert.equal(readRole("owner"), null);
  assert.equal(readRole("custom:"), null);
});

test("every permission the API can grant has a name on screen", () => {
  for (const p of PERMISSIONS) assert.ok(PERMISSION_NAME[p], p);
});
