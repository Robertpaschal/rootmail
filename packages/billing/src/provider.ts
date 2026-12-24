import type { BillingRoute, ExtraId } from "@rootmail/core";

/**
 * The one door to whoever takes the money.
 *
 * Everything Rootmail decides about a plan (prices, limits, what happens on
 * which day) is ours and lives in `account.ts` and the price list. A provider
 * only holds a card, a subscription and invoices. Adding another one means
 * writing this interface for it and nothing else.
 */

export type Interval = "month" | "year";

/** What one subscription charges for. Clients are those past the included ones. */
export interface BilledOrder {
  blocks: number;
  people: number;
  billedClients: number;
  extras: Partial<Record<ExtraId, number>>;
  route: BillingRoute;
  interval: Interval;
  /** The price list these amounts come from. */
  version: string;
}

export interface Payer {
  organizationId: string;
  name: string;
  email: string | null;
  customerId: string | null;
}

/** Where the person pays: inside our page, at the provider's, or (locally) nowhere. */
export type CheckoutStart =
  | { kind: "embedded"; clientSecret: string; publishableKey: string }
  | { kind: "redirect"; url: string }
  | { kind: "done" };

export interface SubscriptionState {
  id: string;
  customerId: string;
  organizationId: string | null;
  /** `late` = a payment is owed and still being tried. */
  status: "active" | "late" | "ended" | "starting";
  /** Null for a price agreed with staff, whose limits are on the custom plan. */
  order: BilledOrder | null;
  currentPeriodEnd: Date | null;
  endsAtPeriodEnd: boolean;
}

export interface Invoice {
  id: string;
  number: string | null;
  createdAt: Date;
  cents: number;
  currency: string;
  status: "paid" | "open" | "void" | "other";
  url: string | null;
  pdfUrl: string | null;
}

export type ProviderEvent =
  | { id: string; type: "subscription"; subscription: SubscriptionState }
  | { id: string; type: "paid"; customerId: string; cents: number; currency: string; invoiceUrl: string | null }
  | { id: string; type: "payment_failed"; customerId: string; subscriptionId: string | null; cents: number; invoiceUrl: string | null }
  | { id: string; type: "ignored" };

export interface BillingProvider {
  readonly id: "stripe" | "local";

  /** A first purchase. The provider collects the card and starts the subscription. */
  startCheckout(payer: Payer, order: BilledOrder, returnUrl: string): Promise<CheckoutStart>;
  /** What changing to `order` today would charge right away, in cents. */
  previewNow(subscriptionId: string, order: BilledOrder): Promise<number>;
  /** Change today and charge the difference for the rest of the period. */
  changeNow(subscriptionId: string, order: BilledOrder): Promise<SubscriptionState>;
  /**
   * The number of clients changed. Fewer costs less from the next bill. More is
   * charged for the days left, on the next bill, or right away on a yearly plan.
   */
  changeClients(subscriptionId: string, order: BilledOrder): Promise<SubscriptionState>;
  /** Keep everything until the period ends, then become `order`. */
  changeAtPeriodEnd(subscriptionId: string, order: BilledOrder): Promise<SubscriptionState>;
  endAtPeriodEnd(subscriptionId: string): Promise<SubscriptionState>;
  /** Undo a change or an ending that hasn't happened yet. */
  keepAsIs(subscriptionId: string): Promise<SubscriptionState>;
  getSubscription(subscriptionId: string): Promise<SubscriptionState | null>;

  /** A page of the provider's where the customer changes their card. */
  cardPageUrl(customerId: string, returnUrl: string): Promise<string>;
  invoices(customerId: string): Promise<Invoice[]>;

  /**
   * Charge for a month's extra emails, once for each `key`: on the next monthly
   * bill, or right away when the plan is yearly or has ended.
   */
  chargeExtraEmails(charge: {
    key: string;
    customerId: string;
    subscriptionId: string | null;
    description: string;
    cents: number;
    onNextBill: boolean;
  }): Promise<void>;

  /** A price agreed with staff, sent as an invoice on terms. */
  startAgreedPlan(payer: Payer, plan: { id: string; name: string; cents: number; interval: Interval }): Promise<SubscriptionState>;
  endNow(subscriptionId: string): Promise<void>;

  /** Check a notice is really from the provider and put it in our words. Throws if not. */
  readEvent(rawBody: Buffer, signature: string): Promise<ProviderEvent>;
}

/** Same money? Order of extras and missing zeros don't matter. */
export function sameOrder(a: BilledOrder, b: BilledOrder): boolean {
  return orderKey(a) === orderKey(b);
}
function orderKey(o: BilledOrder): string {
  const extras = Object.entries(o.extras)
    .filter(([, q]) => (q ?? 0) > 0)
    .sort(([x], [y]) => x.localeCompare(y));
  return JSON.stringify([o.blocks, o.people, o.billedClients, o.route, o.interval, extras]);
}
