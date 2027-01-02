import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { env } from "@rootmail/core";
import { type EntitledOrg, resolveEntitlements } from "./entitlements";
import { blockedBy, ceilings, roomAt, sharedRoomAt, type Usage } from "./metering";
import type { CustomPlan } from "./schema";

const NOW = new Date("2027-02-01T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

const org = (o: Partial<EntitledOrg> = {}): EntitledOrg => ({
  id: "org_test",
  isInternal: false,
  isBeta: false,
  transactionalBlocks: 0,
  marketingContacts: 0,
  billingRoute: "rootmail",
  spendingLimitCents: null,
  paidSince: daysAgo(90),
  pastDueSince: null,
  limitOverrides: {},
  ...o,
});
const custom = (c: Partial<CustomPlan> = {}): CustomPlan =>
  ({
    active: true,
    monthlyQuota: 5_000_000,
    allowOverage: true,
    overagePer1000Cents: 30,
    includedSubTenants: 2_000,
    seats: -1,
    aiCredits: -1,
    people: -1,
    ...c,
  }) as CustomPlan;
const used = (u: Partial<Usage> = {}): Usage => ({
  emails: 0,
  emailsToday: 0,
  marketing: 0,
  marketingToday: 0,
  emailsRootmailToday: 0,
  marketingRootmailToday: 0,
  routeHours: [],
  questions: 0,
  ...u,
});

const saved = { open: env.OPEN_TRY, provider: env.MAIL_PROVIDER, sandbox: env.SES_SANDBOX_MODE };
const sandboxed = (on: boolean) => {
  env.OPEN_TRY = (on ? "true" : "false") as typeof env.OPEN_TRY;
  env.MAIL_PROVIDER = "ses" as typeof env.MAIL_PROVIDER;
  env.SES_SANDBOX_MODE = (on ? "true" : "false") as typeof env.SES_SANDBOX_MODE;
};
before(() => sandboxed(false));
after(() => {
  env.OPEN_TRY = saved.open;
  env.MAIL_PROVIDER = saved.provider;
  env.SES_SANDBOX_MODE = saved.sandbox;
});

describe("what an account may do", () => {
  it("Free is the free amounts, with a footer and no extra emails", () => {
    const e = resolveEntitlements(org(), { now: NOW });
    assert.equal(e.standing, "free");
    assert.deepEqual(
      [e.emails, e.extraEmails, e.emailsPerDay, e.people, e.marketingEmails, e.clients, e.members, e.workspaces],
      [3_000, 0, 500, 500, 1_000, 3, 2, 1],
    );
    assert.equal(e.assistantQuestions, 10);
    assert.equal(e.footer, true);
  });

  it("blocks lift the daily limit and allow extra emails up to their own price", () => {
    const e = resolveEntitlements(org({ transactionalBlocks: 4 }), { now: NOW });
    assert.equal(e.standing, "paid");
    assert.equal(e.emails, 100_000);
    assert.equal(e.emailsPerDay, null);
    assert.equal(e.extraEmails, 80_000); // $32 at $0.40 per 1,000
    assert.equal(e.people, 500, "people stay on the free amount until bought");
    assert.equal(e.marketingEmails, 1_000);
    assert.equal(e.clients, 1_000);
    assert.equal(e.footer, false);
  });

  it("the spending limit can be raised, lowered or turned off", () => {
    const at = (spendingLimitCents: number) =>
      resolveEntitlements(org({ transactionalBlocks: 1, spendingLimitCents }), { now: NOW }).extraEmails;
    assert.equal(at(0), 0);
    assert.equal(at(400), 10_000);
    assert.equal(at(10_000), 250_000);
  });

  it("buying people alone leaves product mail on the free amount", () => {
    const e = resolveEntitlements(org({ marketingContacts: 5_000 }), { now: NOW });
    assert.equal(e.people, 5_000);
    assert.equal(e.marketingEmails, 75_000);
    assert.equal(e.marketingPerDay, null);
    assert.deepEqual([e.emails, e.emailsPerDay, e.extraEmails], [3_000, 500, 0]);
  });

  it("a new Paid account has a daily ceiling for its first 30 days", () => {
    const fresh = org({ transactionalBlocks: 2, marketingContacts: 5_000, paidSince: daysAgo(3) });
    const e = resolveEntitlements(fresh, { now: NOW });
    assert.equal(e.emailsPerDay, 10_000);
    assert.equal(e.marketingPerDay, 5_000);
    assert.equal(e.dailyReason, "new_account");
    assert.equal(resolveEntitlements({ ...fresh, paidSince: daysAgo(30) }, { now: NOW }).emailsPerDay, null);
  });

  it("a late payment changes nothing for 14 days, then gives Free limits", () => {
    const o = org({ transactionalBlocks: 4, marketingContacts: 5_000 });
    const early = resolveEntitlements({ ...o, pastDueSince: daysAgo(13) }, { now: NOW, extras: { sso_scim: 1 } });
    assert.equal(early.standing, "paid");
    assert.equal(early.emails, 100_000);
    const late = resolveEntitlements({ ...o, pastDueSince: daysAgo(14) }, { now: NOW, extras: { sso_scim: 1 } });
    assert.equal(late.standing, "late");
    assert.deepEqual([late.emails, late.people, late.clients, late.extraEmails], [3_000, 500, 3, 0]);
    assert.deepEqual(late.extras, {}, "extras stop too");
  });

  it("a price agreed with staff wins, and stops for a late payment too", () => {
    const e = resolveEntitlements(org(), { now: NOW, custom: custom() });
    assert.equal(e.standing, "custom");
    assert.equal(e.emails, 5_000_000);
    assert.equal(e.extraEmails, null);
    assert.equal(e.clients, 2_000);
    assert.equal(e.members, null);
    const limited = resolveEntitlements(org({ spendingLimitCents: 3_000 }), { now: NOW, custom: custom() });
    assert.equal(limited.extraEmails, 100_000);
    const late = resolveEntitlements(org({ pastDueSince: daysAgo(20) }), { now: NOW, custom: custom() });
    assert.equal(late.standing, "late");
  });

  it("extra questions add to either plan", () => {
    assert.equal(resolveEntitlements(org(), { now: NOW, extras: { assistant_pack: 2 } }).assistantQuestions, 210);
  });

  it("staff can raise the abuse guards on Paid", () => {
    const e = resolveEntitlements(org({ transactionalBlocks: 1, limitOverrides: { members: 400 } }), { now: NOW });
    assert.deepEqual([e.members, e.workspaces], [400, 100]);
  });

  it("our own account is counted, never stopped, and has one workspace", () => {
    const e = resolveEntitlements(org({ isInternal: true }), { now: NOW });
    assert.deepEqual(ceilings(e, "emails"), { month: null, day: null });
    assert.deepEqual(ceilings(e, "marketing"), { month: null, day: null });
    assert.equal(e.workspaces, 1);
    assert.equal(e.footer, false);
  });
});

describe("limits that belong to who delivers", () => {
  it("a tester has every feature and a small daily limit on both kinds of mail", () => {
    const e = resolveEntitlements(org({ isBeta: true }), { now: NOW });
    assert.equal(e.standing, "beta");
    assert.deepEqual([e.clients, e.people, e.members, e.workspaces], [null, null, null, null]);
    assert.deepEqual([e.emailsPerDay, e.marketingPerDay, e.rootmailPerDay, e.rootmailShared], [25, 25, 25, 150]);
    assert.equal(e.dailyReason, "beta");
  });

  it("an own-account plan with nothing connected sends at Free's daily pace", () => {
    const e = resolveEntitlements(org({ transactionalBlocks: 4, billingRoute: "own", paidSince: new Date("2025-01-01") }), { now: NOW });
    assert.equal(e.emailsPerDay, 500);
    assert.equal(e.dailyReason, "own_disconnected");
    assert.equal(e.emails, 100_000);
  });

  it("a tester on their own Amazon account loses the beta limit", () => {
    const e = resolveEntitlements(org({ isBeta: true }), { now: NOW, ownProvider: "ses" });
    assert.deepEqual([e.emailsPerDay, e.marketingPerDay, e.dailyReason], [null, null, null]);
    assert.deepEqual([e.emails, e.rootmailPerDay], [3_000, 25], "the month still counts, and so does our setup");
  });

  it("Free on their own account has no daily limit, only the month", () => {
    for (const ownProvider of ["ses", "mailgun"] as const) {
      const e = resolveEntitlements(org(), { now: NOW, ownProvider });
      assert.deepEqual([e.emailsPerDay, e.marketingPerDay, e.emails, e.marketingEmails], [null, null, 3_000, 1_000]);
      assert.equal(blockedBy(e, used({ emailsToday: 2_999, emails: 2_999 }), "emails", 1, "own"), null);
      assert.equal(blockedBy(e, used({ emailsToday: 3_000, emails: 3_000 }), "emails", 1, "own"), "month");
      assert.equal(e.rootmailPerDay, 500, "what they still send through us keeps Free's pace");
    }
    assert.equal(resolveEntitlements(org(), { now: NOW, ownProvider: "smtp" }).emailsPerDay, 500, "a plain server reports no bounces");
    assert.equal(resolveEntitlements(org(), { now: NOW }).emailsPerDay, 500, "through us it stays");
  });

  it("while we are sandboxed an open account is held to the try-out limit, even if it has paid", () => {
    sandboxed(true);
    try {
      const e = resolveEntitlements(org({ transactionalBlocks: 4 }), { now: NOW });
      assert.equal(e.emailsPerDay, env.ROOTMAIL_ROUTE_DAILY_CAP);
      assert.equal(e.dailyReason, "open_try");
      const own = resolveEntitlements(org({ transactionalBlocks: 4, billingRoute: "own" }), { now: NOW, ownProvider: "ses" });
      assert.equal(own.emailsPerDay, null);
      assert.equal(own.extraEmails, 40_000); // $16 of blocks at the own-account price
    } finally {
      sandboxed(false);
    }
  });

  it("plain SMTP keeps a ceiling, because it reports no bounces", () => {
    const e = resolveEntitlements(org({ transactionalBlocks: 4 }), { now: NOW, ownProvider: "smtp" });
    assert.ok(e.emailsPerDay !== null && e.marketingPerDay !== null);
    assert.equal(e.dailyReason, "own_smtp");
  });
});

describe("Rootmail's setup", () => {
  const hour = (h: number, sent: number) => ({ hour: new Date(Date.UTC(2027, 1, 1, h)), sent });
  const tester = resolveEntitlements(org({ isBeta: true }), { now: NOW });
  const both = resolveEntitlements(org({ isBeta: true }), { now: NOW, ownProvider: "ses" });

  it("is one number for both kinds of mail together", () => {
    const u = used({ emailsRootmailToday: 15, marketingRootmailToday: 10, emailsToday: 15, marketingToday: 10 });
    for (const e of [tester, both]) for (const m of ["emails", "marketing"] as const) assert.equal(blockedBy(e, u, m, 1, "rootmail"), "rootmail_day");
    assert.equal(blockedBy(both, u, "emails", 500, "own"), null, "their own account carries on");
    assert.equal(blockedBy(tester, used({ emailsRootmailToday: 24 }), "marketing", 1, "rootmail"), null);
  });

  it("stops everyone together, and says when there is room", () => {
    const u = used({ routeHours: [hour(3, 100), hour(9, 50)] });
    assert.equal(blockedBy(tester, u, "emails", 1, "rootmail"), "rootmail_shared");
    assert.equal(blockedBy(both, u, "emails", 1, "own"), null);
    assert.equal(roomAt("rootmail_shared", tester, u, 1, NOW).toISOString(), "2027-02-02T04:00:00.000Z");
    assert.equal(sharedRoomAt([hour(3, 2), hour(9, 148)], 3, 150, NOW).toISOString(), "2027-02-02T10:00:00.000Z", "waits for enough, not for the first hour");
    assert.equal(blockedBy(resolveEntitlements(org({ isInternal: true }), { now: NOW }), u, "emails", 50, "rootmail"), null, "our own mail has the rest");
  });
});

describe("which ceiling stops a send", () => {
  const free = resolveEntitlements(org(), { now: NOW });
  it("names the month before the day", () => {
    assert.equal(blockedBy(free, used({ emails: 2_999 }), "emails", 1, "rootmail"), null);
    assert.equal(blockedBy(free, used({ emails: 3_000, emailsToday: 500 }), "emails", 1, "rootmail"), "month");
    assert.equal(blockedBy(free, used({ emails: 900, emailsToday: 500 }), "emails", 1, "rootmail"), "day");
    assert.equal(blockedBy(free, used({ marketing: 600 }), "marketing", 401, "rootmail"), "month");
  });
  it("counts extra emails as room", () => {
    const paid = resolveEntitlements(org({ transactionalBlocks: 1 }), { now: NOW });
    assert.equal(blockedBy(paid, used({ emails: 44_999 }), "emails", 1, "rootmail"), null);
    assert.equal(blockedBy(paid, used({ emails: 45_000 }), "emails", 1, "rootmail"), "month");
  });
});
