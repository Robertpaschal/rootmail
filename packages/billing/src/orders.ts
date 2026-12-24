import {
  billLines,
  type BillLine,
  CLIENT_CENTS,
  CLIENTS_CEILING_CENTS,
  EMAILS_PER_BLOCK,
  EXTRA_IDS,
  EXTRAS,
  type ExtraId,
  isPaidOrder,
  PAID,
  PEOPLE_UNIT,
  type PlanOrder,
  PRICE_LIST_VERSION,
  SELF_SERVE_MAX,
  yearlyCents,
} from "@rootmail/core";
import type { BilledOrder, Interval } from "./provider";

/** What someone asks for on the plan page. */
export interface WantedOrder {
  blocks: number;
  people: number;
  interval: Interval;
  extras: Partial<Record<ExtraId, number>>;
}

/** Clients that cost something: those past the included ones, up to the ceiling. */
export function billedClientsFor(clients: number): number {
  return Math.min(CLIENTS_CEILING_CENTS / CLIENT_CENTS, Math.max(0, clients - PAID.clientsIncluded));
}

/** Why an order can't be sold, in words for the person who asked, or null. */
export function whyNot(
  o: WantedOrder,
  ctx: { ownProvider: boolean; dedicatedAddressOpen: boolean; hasDedicated: number },
): string | null {
  if (o.blocks > SELF_SERVE_MAX.blocks) {
    return `Past ${(SELF_SERVE_MAX.blocks * EMAILS_PER_BLOCK).toLocaleString("en-US")} emails a month we agree a price with you. Write to us and we'll sort it out.`;
  }
  if (o.people > SELF_SERVE_MAX.people) {
    return `Past ${SELF_SERVE_MAX.people.toLocaleString("en-US")} people we agree a price with you. Write to us and we'll sort it out.`;
  }
  if (o.people % PEOPLE_UNIT !== 0) return "People are sold in thousands.";
  for (const id of EXTRA_IDS) {
    const wanted = o.extras[id] ?? 0;
    const x = EXTRAS[id];
    if (wanted === 0) continue;
    if (x.max !== null && wanted > x.max) return `${x.name} is on or off, so one is all you need.`;
    if (id === "dedicated_ip" && wanted > ctx.hasDedicated) {
      if (ctx.ownProvider) return "A dedicated address comes from your own Amazon or Mailgun account when you send through it.";
      if (!ctx.dedicatedAddressOpen) return "Dedicated addresses aren't on sale yet.";
      if (o.blocks < (x.minBlocks ?? 0)) {
        return `A dedicated address needs ${((x.minBlocks ?? 0) * EMAILS_PER_BLOCK).toLocaleString("en-US")} emails a month or more. Below that, the shared addresses land better.`;
      }
    }
  }
  return null;
}

export function toBilled(o: WantedOrder, clients: number, route: BilledOrder["route"], version = PRICE_LIST_VERSION): BilledOrder {
  return {
    blocks: o.blocks,
    people: o.people,
    // Clients are part of a plan, not something sold to an account without one.
    billedClients: isPaidOrder(o) ? billedClientsFor(clients) : 0,
    extras: Object.fromEntries(EXTRA_IDS.flatMap((id) => ((o.extras[id] ?? 0) > 0 ? [[id, o.extras[id]]] : []))),
    route,
    interval: o.interval,
    version,
  };
}

/** Nothing on the bill at all, so there is no subscription to have. */
export function isEmpty(o: Pick<WantedOrder, "blocks" | "people" | "extras">): boolean {
  return !isPaidOrder(o) && EXTRA_IDS.every((id) => (o.extras[id] ?? 0) === 0);
}

/**
 * Split a change into what happens today and what waits.
 *
 * More of anything starts at once. Less of anything waits for the end of the
 * period, because it is already paid for. One change can do both.
 */
export function splitChange(current: BilledOrder, wanted: BilledOrder): { now: BilledOrder; later: BilledOrder | null } {
  const extras: Partial<Record<ExtraId, number>> = {};
  for (const id of EXTRA_IDS) {
    const most = Math.max(current.extras[id] ?? 0, wanted.extras[id] ?? 0);
    if (most > 0) extras[id] = most;
  }
  const now: BilledOrder = {
    ...wanted,
    blocks: Math.max(current.blocks, wanted.blocks),
    people: Math.max(current.people, wanted.people),
    billedClients: Math.max(current.billedClients, wanted.billedClients),
    extras,
    // Paying for a year starts today; going back to monthly waits for the year to end.
    interval: current.interval === "year" ? "year" : wanted.interval,
    // A different sender changes the price, so it waits with the smaller things.
    route: current.route,
    version: current.version,
  };
  const same = (a: BilledOrder, b: BilledOrder) =>
    a.blocks === b.blocks &&
    a.people === b.people &&
    a.billedClients === b.billedClients &&
    a.interval === b.interval &&
    a.route === b.route &&
    EXTRA_IDS.every((id) => (a.extras[id] ?? 0) === (b.extras[id] ?? 0));
  return { now, later: same(now, wanted) ? null : wanted };
}

/** The bill for an order, as lines, for one period. */
export function billFor(o: PlanOrder, interval: Interval): { lines: BillLine[]; cents: number } {
  const lines = billLines(o).map((l) => (interval === "year" ? { ...l, cents: yearlyCents(l.cents) } : l));
  return { lines, cents: lines.reduce((sum, l) => sum + l.cents, 0) };
}
