import {
  type BillLine,
  Errors,
  isPaidOrder,
  planChangedEmail,
  planEndingEmail,
  PRICE_LIST_VERSION,
  purchasesOpen,
} from "@rootmail/core";
import { activeClientCount, db, entitlementsFor, type Organization, organizations, type PendingOrder } from "@rootmail/db";
import { eq } from "drizzle-orm";
import { applySubscription, currentOrder, ownerOf, tellOwner } from "./account";
import { LocalProvider } from "./local";
import { billFor, isEmpty, splitChange, toBilled, type WantedOrder, whyNot } from "./orders";
import { type BilledOrder, type BillingProvider, type CheckoutStart, sameOrder } from "./provider";

export type ChangeResult =
  | { state: "checkout"; checkout: Exclude<CheckoutStart, { kind: "done" }> }
  /** `later` is the day the rest of the change happens, when some of it waits. */
  | { state: "changed"; later: Date | null }
  | { state: "nothing_to_change" };

export interface ChangePreview {
  /** Charged today, in cents. Null when the provider only knows at checkout (tax). */
  today: number;
  /** Things that start today. */
  startsNow: boolean;
  /** The day anything smaller takes effect, or null. */
  laterOn: Date | null;
  /** The bill once everything has taken effect. */
  lines: BillLine[];
  cents: number;
  interval: WantedOrder["interval"];
}

interface Plan {
  current: BilledOrder;
  wanted: BilledOrder;
  bill: { lines: BillLine[]; cents: number };
  now: BilledOrder;
  later: BilledOrder | null;
}

/** Check an order can be sold to this account and work out what it changes. */
async function planChange(org: Organization, w: WantedOrder): Promise<Plan> {
  const e = await entitlementsFor(org);
  if (e.standing === "custom") {
    throw Errors.badRequest("Your plan has a price we agreed with you. Write to us and we'll change it together.");
  }
  const current = await currentOrder(org);
  const reason = whyNot(w, {
    ownProvider: e.ownProviderActive,
    // On sale once Amazon lets us send to anyone, by hand.
    dedicatedAddressOpen: false,
    hasDedicated: current.extras.dedicated_ip ?? 0,
  });
  if (reason) throw Errors.badRequest(reason);

  const clients = await activeClientCount(org.id);
  const route = e.ownProviderActive ? "own" : "rootmail";
  const version = org.billingSubscriptionId && current.version ? current.version : PRICE_LIST_VERSION;
  const wanted = toBilled(w, clients, route, version);
  const from = { ...current, version };
  const { now, later } = splitChange(from, wanted);
  return { current: from, wanted, now, later, bill: billFor({ ...w, clients, route }, w.interval) };
}

const buysMore = (p: Plan) => !sameOrder(p.now, p.current);

export async function previewChange(org: Organization, w: WantedOrder, provider: BillingProvider): Promise<ChangePreview> {
  const p = await planChange(org, w);
  const base = { lines: p.bill.lines, cents: p.bill.cents, interval: w.interval };
  if (!org.billingSubscriptionId) {
    return { ...base, today: p.bill.cents, startsNow: !isEmpty(w), laterOn: null };
  }
  const more = buysMore(p);
  return {
    ...base,
    today: more ? await provider.previewNow(org.billingSubscriptionId, p.now) : 0,
    startsNow: more,
    laterOn: p.later ? org.currentPeriodEnd : null,
  };
}

export async function changePlan(
  org: Organization,
  w: WantedOrder,
  opts: { provider: BillingProvider; returnUrl: string; keep?: PendingOrder["keep"] },
): Promise<ChangeResult> {
  const { provider } = opts;
  const p = await planChange(org, w);
  const subId = org.billingSubscriptionId;

  // --- First purchase -----------------------------------------------------------
  if (!subId) {
    if (isEmpty(w)) return { state: "nothing_to_change" };
    if (!purchasesOpen()) throw Errors.purchasesClosed();
    const owner = await ownerOf(org.id);
    const payer = { organizationId: org.id, name: org.name, email: owner?.email ?? null, customerId: org.billingCustomerId };
    const checkout = await provider.startCheckout(payer, p.wanted, opts.returnUrl);
    if (checkout.kind !== "done") return { state: "checkout", checkout };
    if (provider instanceof LocalProvider) await applySubscription(provider.started(payer, p.wanted), provider.id);
    return { state: "changed", later: null };
  }

  // --- Changing one ----------------------------------------------------------------
  const more = buysMore(p);
  if (org.pastDueSince && more) {
    throw Errors.badRequest("There's a payment still owed on your plan. Update your card first, then add more.");
  }
  if (more && !purchasesOpen()) throw Errors.purchasesClosed();
  if (!more && !p.later) {
    if (!org.pendingOrder) return { state: "nothing_to_change" };
    await keepPlan(org, provider);
    return { state: "changed", later: null };
  }

  if (more) {
    await applySubscription(await provider.changeNow(subId, p.now), provider.id);
  }
  if (p.later) {
    const pendingOrder: PendingOrder = {
      blocks: w.blocks,
      people: w.people,
      interval: w.interval,
      extras: p.wanted.extras,
      ...(isPaidOrder(w) ? {} : { keep: opts.keep }),
    };
    // Noted first: the provider's own notice can arrive before we get back here.
    await db.update(organizations).set({ pendingOrder, updatedAt: new Date() }).where(eq(organizations.id, org.id));
    const state = isEmpty(w) ? await provider.endAtPeriodEnd(subId) : await provider.changeAtPeriodEnd(subId, p.later);
    await applySubscription(state, provider.id);
    const on = state.currentPeriodEnd ?? new Date();
    await tellOwner(org.id, (name) =>
      isEmpty(w)
        ? planEndingEmail(name, { endsOn: on })
        : planChangedEmail(name, { ...p.bill, interval: w.interval, startsOn: on }),
    );
    return { state: "changed", later: on };
  }
  await tellOwner(org.id, (name) => planChangedEmail(name, { ...p.bill, interval: w.interval, startsOn: null }));
  return { state: "changed", later: null };
}

/** Undo a smaller plan or a cancellation that hasn't happened yet. */
export async function keepPlan(org: Organization, provider: BillingProvider): Promise<void> {
  if (!org.billingSubscriptionId || !org.pendingOrder) return;
  const state = await provider.keepAsIs(org.billingSubscriptionId);
  await db.update(organizations).set({ pendingOrder: null, updatedAt: new Date() }).where(eq(organizations.id, org.id));
  await applySubscription(state, provider.id);
}
