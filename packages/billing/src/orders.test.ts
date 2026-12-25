import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { billedClientsFor, billFor, splitChange, toBilled, whyNot, type WantedOrder } from "./orders";
import { type BilledOrder, sameOrder } from "./provider";
import { itemsFor, lookupKey, readSubscription, wantedPrices } from "./stripe";

const want = (o: Partial<WantedOrder> = {}): WantedOrder => ({ blocks: 0, people: 0, interval: "month", extras: {}, ...o });
const billed = (o: Partial<BilledOrder> = {}): BilledOrder => ({
  blocks: 0, people: 0, billedClients: 0, extras: {}, route: "rootmail", interval: "month", version: "v1", ...o,
});

describe("clients on the bill", () => {
  it("are those past ten, up to the ceiling", () => {
    assert.deepEqual([0, 10, 11, 25, 50, 1_000].map(billedClientsFor), [0, 0, 1, 15, 40, 40]);
  });
  it("cost nothing without a plan", () => {
    assert.equal(toBilled(want({ extras: { sso_scim: 1 } }), 30, "rootmail").billedClients, 0);
  });
});

describe("what happens today and what waits", () => {
  it("more starts now", () => {
    const { now, later } = splitChange(billed({ blocks: 1 }), billed({ blocks: 4 }));
    assert.equal(now.blocks, 4);
    assert.equal(later, null);
  });
  it("less waits", () => {
    const { now, later } = splitChange(billed({ blocks: 4 }), billed({ blocks: 1 }));
    assert.equal(now.blocks, 4);
    assert.equal(later?.blocks, 1);
  });
  it("one change can do both", () => {
    const { now, later } = splitChange(billed({ blocks: 4, people: 1_000, extras: { sso_scim: 1 } }), billed({ blocks: 1, people: 5_000 }));
    assert.deepEqual([now.blocks, now.people, now.extras.sso_scim], [4, 5_000, 1]);
    assert.deepEqual([later?.blocks, later?.people, later?.extras.sso_scim], [1, 5_000, undefined]);
  });
  it("a year starts now, and going back to monthly waits for it to end", () => {
    assert.equal(splitChange(billed({ blocks: 1 }), billed({ blocks: 1, interval: "year" })).now.interval, "year");
    const back = splitChange(billed({ blocks: 1, interval: "year" }), billed({ blocks: 1 }));
    assert.equal(back.now.interval, "year");
    assert.equal(back.later?.interval, "month");
  });
});

describe("what can't be sold", () => {
  const ctx = { ownProvider: false, dedicatedAddressOpen: true, hasDedicated: 0 };
  it("past the self-serve sizes", () => {
    assert.match(whyNot(want({ blocks: 81 }), ctx)!, /agree a price/);
    assert.match(whyNot(want({ people: 251_000 }), ctx)!, /agree a price/);
  });
  it("a dedicated address below 100,000 emails, on your own account, or before it opens", () => {
    assert.match(whyNot(want({ blocks: 3, extras: { dedicated_ip: 1 } }), ctx)!, /100,000/);
    assert.match(whyNot(want({ blocks: 4, extras: { dedicated_ip: 1 } }), { ...ctx, ownProvider: true })!, /own Amazon/);
    assert.match(whyNot(want({ blocks: 4, extras: { dedicated_ip: 1 } }), { ...ctx, dedicatedAddressOpen: false })!, /aren't on sale/);
    assert.equal(whyNot(want({ blocks: 4, extras: { dedicated_ip: 1 } }), ctx), null);
  });
});

describe("a year", () => {
  it("costs ten months on every line", () => {
    const o = { blocks: 4, people: 5_000, clients: 25, extras: { sso_scim: 1 } };
    assert.equal(billFor(o, "month").cents, 3_200 + 4_000 + 1_500 + 4_000);
    assert.equal(billFor(o, "year").cents, 10 * billFor(o, "month").cents);
  });
});

describe("prices at Stripe", () => {
  it("name every item, route and interval once", () => {
    const keys = wantedPrices().map((p) => p.key);
    assert.equal(new Set(keys).size, keys.length);
    // emails and people on two routes, clients and four extras on one, monthly and yearly
    assert.equal(keys.length, (2 * 2 + 1 + 4) * 2);
  });
  it("the steps charge what the price list charges", () => {
    const monthly = wantedPrices().find((p) => p.key === lookupKey("emails", "rootmail", "month"))!;
    assert.deepEqual(monthly.params.tiers, [
      { up_to: 4, unit_amount: 800 },
      { up_to: 20, unit_amount: 700 },
      { up_to: "inf", unit_amount: 600 },
    ]);
    const yearly = wantedPrices().find((p) => p.key === lookupKey("clients", "rootmail", "year"))!;
    assert.equal(yearly.params.unit_amount, 1_000);
  });
  it("an order read back from Stripe is the order that was sold", () => {
    const order = billed({ blocks: 4, people: 5_000, billedClients: 15, extras: { assistant_pack: 2 }, route: "own", interval: "year", version: "2026-12" });
    const byKey = new Map(wantedPrices().map((p) => [p.key, p]));
    const items = itemsFor(order).map((i, n) => {
      const p = byKey.get(i.key)!;
      return {
        id: `si_${n}`,
        quantity: i.quantity,
        current_period_end: 1_800_000_000,
        price: { id: `price_${n}`, metadata: p.params.metadata, recurring: p.params.recurring },
      };
    });
    const state = readSubscription({
      id: "sub_1", customer: "cus_1", status: "active", metadata: { organization_id: "org_1" }, cancel_at_period_end: false, items: { data: items },
    } as never);
    assert.ok(sameOrder(state.order!, order), JSON.stringify(state.order));
    assert.equal(state.organizationId, "org_1");
    assert.equal(state.currentPeriodEnd?.getTime(), 1_800_000_000_000);
  });
});
