import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  billLines,
  clientCents,
  emailCents,
  EXTRAS,
  extraEmailCents,
  extraEmailsAllowed,
  formatUsd,
  FREE_LIMITS,
  limitsForOrder,
  monthlyCents,
  peopleCents,
  publicPriceList,
  SELF_SERVE_MAX,
  yearlyCents,
} from "./pricing";

/** Every number here is one a page quotes. If one moves, page 6 moves first. */
describe("the price list matches what we publish", () => {
  it("emails, by place in the order", () => {
    assert.deepEqual([1, 4, 8, 20, 40, 80].map((b) => emailCents(b) / 100), [8, 32, 60, 144, 264, 504]);
    assert.deepEqual([1, 4, 20].map((b) => emailCents(b, "own") / 100), [4, 16, 72]);
  });

  it("people, by size of the list", () => {
    assert.deepEqual([1_000, 5_000, 10_000, 50_000, 100_000, 250_000].map((n) => peopleCents(n) / 100), [8, 40, 80, 280, 455, 980]);
    assert.deepEqual([5_000, 10_000, 20_000, 50_000].map((n) => peopleCents(n, "own") / 100), [15, 30, 40, 70]);
    assert.equal(peopleCents(1_001), 1_600, "a part of a thousand is a whole one");
  });

  it("clients: ten included, a dollar each, never past forty", () => {
    assert.deepEqual([0, 10, 11, 25, 50, 51, 1_000].map((n) => clientCents(n) / 100), [0, 0, 1, 15, 40, 40, 40]);
  });

  it("the bill for an agency: 50 clients and 100,000 emails", () => {
    const order = { blocks: 4, people: 0, clients: 50 };
    assert.deepEqual(billLines(order).map((l) => [l.id, l.cents]), [["emails", 3_200], ["clients", 4_000]]);
    assert.equal(monthlyCents(order), 7_200);
    assert.equal(yearlyCents(7_200), 72_000);
  });

  it("extras are the four we publish", () => {
    assert.deepEqual(Object.values(EXTRAS).map((e) => [e.id, e.cents / 100]), [["dedicated_ip", 49], ["sso_scim", 40], ["compliance", 25], ["assistant_pack", 15]]);
  });
});

describe("a bigger order never costs less", () => {
  for (const route of ["rootmail", "own"] as const) {
    it(route, () => {
      for (let b = 1; b <= SELF_SERVE_MAX.blocks; b++) assert.ok(emailCents(b, route) > emailCents(b - 1, route));
      for (let k = 1; k <= 250; k++) assert.ok(peopleCents(k * 1_000, route) > peopleCents((k - 1) * 1_000, route));
      assert.ok(emailCents(80, "own") < emailCents(80) && peopleCents(50_000, "own") < peopleCents(50_000));
    });
  }
});

describe("what an order holds", () => {
  it("Free is Free, and clients alone don't make a bill", () => {
    assert.deepEqual(limitsForOrder({ blocks: 0, people: 0 }), FREE_LIMITS);
    assert.deepEqual(billLines({ blocks: 0, people: 0, clients: 40 }), []);
  });

  it("buying one meter leaves the other on its free amount", () => {
    const emails = limitsForOrder({ blocks: 2, people: 0 });
    assert.deepEqual([emails.emails, emails.emailsPerDay, emails.people, emails.marketingEmails, emails.footer], [50_000, null, 500, 1_000, false]);
    const people = limitsForOrder({ blocks: 0, people: 5_000 });
    assert.deepEqual([people.emails, people.emailsPerDay, people.people, people.marketingEmails], [3_000, 500, 5_000, 75_000]);
  });

  it("the spending limit starts at the price of the blocks, and 0 turns it off", () => {
    assert.equal(extraEmailsAllowed({ blocks: 4 }, null), 80_000);
    assert.equal(extraEmailCents(80_000), emailCents(4));
    assert.equal(extraEmailsAllowed({ blocks: 4 }, 0), 0);
    assert.equal(extraEmailsAllowed({ blocks: 0 }, null), 0);
    assert.equal(extraEmailCents(1), 40);
  });
});

it("reads as money and travels as JSON", () => {
  assert.deepEqual([800, 350, 123_400].map(formatUsd), ["$8", "$3.50", "$1,234"]);
  assert.deepEqual(JSON.parse(JSON.stringify(publicPriceList())), publicPriceList());
});
