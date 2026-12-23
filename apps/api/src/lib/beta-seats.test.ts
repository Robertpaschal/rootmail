import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { inArray, like } from "drizzle-orm";
import { newId } from "@rootmail/core";
import { betaInvites, closeDb, db, organizations } from "@rootmail/db";
import { autoAdmitRemaining, autoSeatRoster } from "./beta-waitlist";

/**
 * Seats are what the public page shows as "N of 8 left". Only real testers may
 * take one: our own accounts, test fixtures and deleted accounts never do.
 */
describe("beta seats", () => {
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1e4)}`;
  const day = 86_400_000;
  const live = new Date(Date.now() + day);
  const orgIds: string[] = [];

  after(async () => {
    await db.delete(organizations).where(inArray(organizations.id, orgIds));
    await db.delete(betaInvites).where(like(betaInvites.code, `beta-S${stamp}%`));
    await closeDb();
  });

  it("counts real testers and pending real invites, never internal, test or deleted accounts", async () => {
    const before = await autoAdmitRemaining();
    const invite = (suffix: string, email: string, extra: Partial<typeof betaInvites.$inferInsert> = {}) => {
      const id = newId("betaInvite");
      return { id, code: `beta-S${stamp}${suffix}`, label: `auto: ${email}`, maxUses: 1, expiresAt: live, ...extra };
    };
    const pendingReal = invite("a", `pending-${stamp}@example.com`);
    const simulator = invite("b", `success+${stamp}@simulator.amazonses.com`);
    const ours = invite("c", `founder-${stamp}@rootmail.io`);
    const testAlias = invite("d", `delivered-${stamp}@test.rootmail.dev`);
    const redeemedThenDeleted = invite("e", `gone-${stamp}@example.com`, { usedCount: 1 });
    const heldByTester = invite("f", `tester-${stamp}@example.com`, { usedCount: 1 });
    const heldByInternal = invite("g", `internal-${stamp}@example.com`, { usedCount: 1 });
    const expired = invite("h", `late-${stamp}@example.com`, { expiresAt: new Date(Date.now() - day) });
    const revoked = invite("i", `revoked-${stamp}@example.com`, { revokedAt: new Date() });
    await db.insert(betaInvites).values([
      pendingReal, simulator, ours, testAlias, redeemedThenDeleted, heldByTester, heldByInternal, expired, revoked,
    ]);
    const tester = `org_seat_t_${stamp}`;
    const internal = `org_seat_i_${stamp}`;
    orgIds.push(tester, internal);
    await db.insert(organizations).values([
      { id: tester, name: "Seat tester", slug: `seat-t-${stamp}`, isBeta: true, betaInviteId: heldByTester.id },
      { id: internal, name: "Seat internal", slug: `seat-i-${stamp}`, isInternal: true, isBeta: true, betaInviteId: heldByInternal.id },
    ]);

    const now = await autoAdmitRemaining();
    assert.equal(now.used - before.used, 2, "only the pending real invite and the real tester hold seats");

    const reasons = new Map((await autoSeatRoster()).map((r) => [r.id, r.reason]));
    assert.equal(reasons.get(pendingReal.id), "held_waiting_to_be_claimed");
    assert.equal(reasons.get(heldByTester.id), "held_by_tester");
    for (const i of [simulator, ours, testAlias]) assert.equal(reasons.get(i.id), "test_or_internal_address");
    assert.equal(reasons.get(redeemedThenDeleted.id), "redeemed_by_deleted_or_internal_account");
    assert.equal(reasons.get(heldByInternal.id), "redeemed_by_deleted_or_internal_account");
    assert.equal(reasons.get(expired.id), "expired_unclaimed");
    assert.equal(reasons.get(revoked.id), "revoked");
  });
});
