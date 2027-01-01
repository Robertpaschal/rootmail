import Stripe from "stripe";
import {
  type BillingRoute,
  CLIENT_CENTS,
  EMAIL_STEPS,
  EXTRA_IDS,
  EXTRAS,
  type ExtraId,
  PEOPLE_STEPS,
  PEOPLE_UNIT,
  PRICE_LIST_VERSION,
  type PriceStep,
  yearlyCents,
} from "@rootmail/core";
import type {
  BilledOrder,
  BillingProvider,
  CheckoutStart,
  Interval,
  Invoice,
  Payer,
  ProviderEvent,
  SubscriptionState,
} from "./provider";

/** The things a subscription can charge for, each one price at Stripe. */
type ItemId = "emails" | "people" | "clients" | ExtraId;

const PRODUCT_NAMES: Record<ItemId, string> = {
  emails: "Emails (blocks of 25,000)",
  people: "People (thousands)",
  clients: "Clients past the first 10",
  ...(Object.fromEntries(EXTRA_IDS.map((id) => [id, EXTRAS[id].name])) as Record<ExtraId, string>),
};

/**
 * One name for each price. A change of price is a new version and so a new
 * price at Stripe; customers on the old one keep it until they are moved.
 */
export function lookupKey(item: ItemId, route: BillingRoute, interval: Interval, version = PRICE_LIST_VERSION): string {
  const priced = item === "emails" || item === "people" ? `${item}_${route}` : item;
  return `rootmail_${version}_${priced}_${interval}`;
}

/** Every price the list needs at Stripe. */
export function wantedPrices(): { key: string; item: ItemId; params: Stripe.PriceCreateParams }[] {
  const per = (cents: number, interval: Interval) => (interval === "year" ? yearlyCents(cents) : cents);
  const stepped = (steps: readonly PriceStep[], interval: Interval) => ({
    billing_scheme: "tiered" as const,
    tiers_mode: "graduated" as const,
    tiers: steps.map((s, i) => ({
      up_to: i === steps.length - 1 ? ("inf" as const) : s.upTo,
      unit_amount: per(s.cents, interval),
    })),
  });
  const out: { key: string; item: ItemId; params: Stripe.PriceCreateParams }[] = [];
  const add = (item: ItemId, route: BillingRoute, interval: Interval, amount: Partial<Stripe.PriceCreateParams>) =>
    out.push({
      key: lookupKey(item, route, interval),
      item,
      params: {
        currency: "usd",
        recurring: { interval },
        lookup_key: lookupKey(item, route, interval),
        metadata: { rootmail_item: item, rootmail_route: route, rootmail_version: PRICE_LIST_VERSION },
        ...amount,
      },
    });
  for (const interval of ["month", "year"] as const) {
    for (const route of ["rootmail", "own"] as const) {
      add("emails", route, interval, stepped(EMAIL_STEPS[route], interval));
      add("people", route, interval, stepped(PEOPLE_STEPS[route], interval));
    }
    add("clients", "rootmail", interval, { unit_amount: per(CLIENT_CENTS, interval) });
    for (const id of EXTRA_IDS) add(id, "rootmail", interval, { unit_amount: per(EXTRAS[id].cents, interval) });
  }
  return out;
}

export function itemsFor(order: BilledOrder): { key: string; quantity: number }[] {
  const item = (id: ItemId, quantity: number) =>
    quantity > 0 ? [{ key: lookupKey(id, order.route, order.interval, order.version), quantity }] : [];
  return [
    ...item("emails", order.blocks),
    ...item("people", Math.ceil(order.people / PEOPLE_UNIT)),
    ...item("clients", order.billedClients),
    ...EXTRA_IDS.flatMap((id) => item(id, order.extras[id] ?? 0)),
  ];
}

const idOf = (x: string | { id: string } | null | undefined): string | null =>
  !x ? null : typeof x === "string" ? x : x.id;

/** Put a Stripe subscription in our words, reading what each price says it is. */
export function readSubscription(sub: Stripe.Subscription): SubscriptionState {
  const status: SubscriptionState["status"] =
    sub.status === "active" || sub.status === "trialing"
      ? "active"
      : sub.status === "past_due" || sub.status === "unpaid"
        ? "late"
        : sub.status === "canceled" || sub.status === "incomplete_expired"
          ? "ended"
          : "starting";
  const ends = sub.items.data.map((i) => i.current_period_end).filter((n): n is number => typeof n === "number");
  let order: BilledOrder | null = null;
  if (sub.metadata?.rootmail_kind !== "agreed") {
    order = { blocks: 0, people: 0, billedClients: 0, extras: {}, route: "rootmail", interval: "month", version: PRICE_LIST_VERSION };
    for (const i of sub.items.data) {
      const item = i.price.metadata?.rootmail_item as ItemId | undefined;
      const quantity = i.quantity ?? 0;
      if (!item) continue;
      order.interval = i.price.recurring?.interval === "year" ? "year" : "month";
      order.version = i.price.metadata.rootmail_version ?? order.version;
      if (item === "emails") order.blocks = quantity;
      else if (item === "people") order.people = quantity * PEOPLE_UNIT;
      else if (item === "clients") order.billedClients = quantity;
      else order.extras[item] = quantity;
      if (item === "emails" || item === "people") order.route = i.price.metadata.rootmail_route === "own" ? "own" : "rootmail";
    }
  }
  return {
    id: sub.id,
    customerId: idOf(sub.customer)!,
    organizationId: sub.metadata?.organization_id ?? null,
    status,
    order,
    currentPeriodEnd: ends.length ? new Date(Math.max(...ends) * 1000) : null,
    endsAtPeriodEnd: sub.cancel_at_period_end,
  };
}

export class StripeProvider implements BillingProvider {
  readonly id = "stripe" as const;
  private prices = new Map<string, string>();

  constructor(
    private stripe: Stripe,
    private config: { publishableKey?: string; webhookSecret?: string; collectTax?: boolean },
  ) {}

  /** Stripe's own id for each of our price names, asked for once. */
  private async priceIds(keys: string[]): Promise<Map<string, string>> {
    const missing = keys.filter((k) => !this.prices.has(k));
    if (missing.length) {
      // Stripe takes ten names at a time.
      for (let i = 0; i < missing.length; i += 10) {
        const found = await this.stripe.prices.list({ lookup_keys: missing.slice(i, i + 10), active: true, limit: 10 });
        for (const p of found.data) if (p.lookup_key) this.prices.set(p.lookup_key, p.id);
      }
    }
    const unset = keys.filter((k) => !this.prices.has(k));
    // Never sell a plan with a line quietly missing.
    if (unset.length) throw new Error(`No price at Stripe for: ${unset.join(", ")}. Run the price sync.`);
    return this.prices;
  }

  /** Prices on the list that Stripe doesn't have. */
  async missingPrices(): Promise<string[]> {
    const missing: string[] = [];
    for (const w of wantedPrices()) {
      const found = await this.stripe.prices.list({ lookup_keys: [w.key], active: true, limit: 1 });
      if (found.data.length === 0) missing.push(w.key);
    }
    return missing;
  }

  /** Create any price the list has and Stripe doesn't. Never edits one that exists. */
  async syncPrices(): Promise<{ created: string[] }> {
    const created: string[] = [];
    const products = new Map<ItemId, string>();
    for (const w of wantedPrices()) {
      const found = await this.stripe.prices.list({ lookup_keys: [w.key], active: true, limit: 1 });
      if (found.data.length) continue;
      let product = products.get(w.item);
      if (!product) {
        const id = `rootmail_${w.item}`;
        product = await this.stripe.products
          .retrieve(id)
          .then((p) => p.id)
          .catch(async () => (await this.stripe.products.create({ id, name: PRODUCT_NAMES[w.item] })).id);
        products.set(w.item, product);
      }
      await this.stripe.prices.create({ ...w.params, product }, { idempotencyKey: `price_${w.key}` });
      created.push(w.key);
    }
    return { created };
  }

  private async customer(payer: Payer): Promise<string> {
    if (payer.customerId) return payer.customerId;
    const c = await this.stripe.customers.create(
      { name: payer.name, email: payer.email ?? undefined, metadata: { organization_id: payer.organizationId } },
      { idempotencyKey: `customer_${payer.organizationId}` },
    );
    return c.id;
  }

  async startCheckout(payer: Payer, order: BilledOrder, returnUrl: string): Promise<CheckoutStart> {
    const key = this.config.publishableKey;
    if (!key) throw new Error("STRIPE_PUBLISHABLE_KEY is not set");
    const wanted = itemsFor(order);
    const ids = await this.priceIds(wanted.map((i) => i.key));
    const metadata = { organization_id: payer.organizationId };
    const session = await this.stripe.checkout.sessions.create({
      mode: "subscription",
      ui_mode: "embedded_page",
      customer: await this.customer(payer),
      line_items: wanted.map((i) => ({ price: ids.get(i.key)!, quantity: i.quantity })),
      allow_promotion_codes: true,
      ...(this.config.collectTax
        ? {
            automatic_tax: { enabled: true },
            customer_update: { address: "auto" as const, name: "auto" as const },
            tax_id_collection: { enabled: true },
          }
        : {}),
      return_url: `${returnUrl}${returnUrl.includes("?") ? "&" : "?"}session={CHECKOUT_SESSION_ID}`,
      metadata,
      subscription_data: { metadata },
    });
    if (!session.client_secret) throw new Error("Stripe returned no checkout");
    return { kind: "embedded", clientSecret: session.client_secret, publishableKey: key };
  }

  /** The item changes that turn a subscription into `order`. */
  private async itemChanges(sub: Stripe.Subscription, order: BilledOrder) {
    const wanted = itemsFor(order);
    const ids = await this.priceIds(wanted.map((i) => i.key));
    const open = new Map(sub.items.data.map((i) => [i.price.id, i]));
    const changes: { id?: string; price?: string; quantity?: number; deleted?: boolean }[] = [];
    for (const w of wanted) {
      const price = ids.get(w.key)!;
      const has = open.get(price);
      open.delete(price);
      if (!has) changes.push({ price, quantity: w.quantity });
      else if (has.quantity !== w.quantity) changes.push({ id: has.id, quantity: w.quantity });
    }
    for (const gone of open.values()) changes.push({ id: gone.id, deleted: true });
    return changes;
  }

  async previewNow(subscriptionId: string, order: BilledOrder): Promise<number> {
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const items = await this.itemChanges(sub, order);
    if (items.length === 0) return 0;
    const preview = await this.stripe.invoices.createPreview({
      customer: idOf(sub.customer)!,
      subscription: sub.id,
      subscription_details: { items, proration_behavior: "always_invoice" },
    });
    return Math.max(0, preview.amount_due);
  }

  async changeNow(subscriptionId: string, order: BilledOrder): Promise<SubscriptionState> {
    let sub = await this.dropPlannedChange(subscriptionId);
    const items = await this.itemChanges(sub, order);
    if (items.length > 0) {
      sub = await this.stripe.subscriptions.update(sub.id, {
        items,
        proration_behavior: "always_invoice",
        // If the card refuses the difference, nothing changes and we can say so.
        payment_behavior: "error_if_incomplete",
      });
    }
    return readSubscription(sub);
  }

  async changeClients(subscriptionId: string, order: BilledOrder): Promise<SubscriptionState> {
    const sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const before = readSubscription(sub).order?.billedClients ?? 0;
    const items = await this.itemChanges(sub, order);
    if (items.length === 0) return readSubscription(sub);
    return readSubscription(
      await this.stripe.subscriptions.update(sub.id, {
        items,
        proration_behavior: order.billedClients < before ? "none" : order.interval === "year" ? "always_invoice" : "create_prorations",
      }),
    );
  }

  async changeAtPeriodEnd(subscriptionId: string, order: BilledOrder): Promise<SubscriptionState> {
    const sub = await this.dropPlannedChange(subscriptionId);
    const wanted = itemsFor(order);
    const ids = await this.priceIds(wanted.map((i) => i.key));
    const schedule = await this.stripe.subscriptionSchedules.create({ from_subscription: sub.id });
    const now = schedule.phases[0];
    await this.stripe.subscriptionSchedules.update(schedule.id, {
      end_behavior: "release",
      phases: [
        {
          start_date: now.start_date,
          end_date: now.end_date,
          items: now.items.map((i) => ({ price: idOf(i.price)!, quantity: i.quantity })),
        },
        {
          items: wanted.map((i) => ({ price: ids.get(i.key)!, quantity: i.quantity })),
          proration_behavior: "none",
          metadata: sub.metadata,
        },
      ],
    });
    return readSubscription(await this.stripe.subscriptions.retrieve(sub.id));
  }

  async endAtPeriodEnd(subscriptionId: string): Promise<SubscriptionState> {
    const sub = await this.dropPlannedChange(subscriptionId);
    return readSubscription(await this.stripe.subscriptions.update(sub.id, { cancel_at_period_end: true }));
  }

  async keepAsIs(subscriptionId: string): Promise<SubscriptionState> {
    return readSubscription(await this.dropPlannedChange(subscriptionId));
  }

  /** Clear a planned change or ending, so what comes next starts from today's plan. */
  private async dropPlannedChange(subscriptionId: string): Promise<Stripe.Subscription> {
    let sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    const schedule = idOf(sub.schedule);
    if (schedule) {
      await this.stripe.subscriptionSchedules.release(schedule);
      sub = await this.stripe.subscriptions.retrieve(subscriptionId);
    }
    if (sub.cancel_at_period_end) {
      sub = await this.stripe.subscriptions.update(sub.id, { cancel_at_period_end: false });
    }
    return sub;
  }

  async getSubscription(subscriptionId: string): Promise<SubscriptionState | null> {
    try {
      return readSubscription(await this.stripe.subscriptions.retrieve(subscriptionId));
    } catch (err) {
      if (err instanceof Stripe.errors.StripeInvalidRequestError && err.code === "resource_missing") return null;
      throw err;
    }
  }

  async cardPageUrl(customerId: string, returnUrl: string): Promise<string> {
    const session = await this.stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
      flow_data: { type: "payment_method_update" },
    });
    return session.url;
  }

  async invoices(customerId: string): Promise<Invoice[]> {
    const res = await this.stripe.invoices.list({ customer: customerId, limit: 24 });
    return res.data
      .filter((i) => i.status !== "draft")
      .map((i) => ({
        id: i.id!,
        number: i.number ?? null,
        createdAt: new Date(i.created * 1000),
        cents: i.status === "paid" ? i.amount_paid : i.amount_due,
        currency: i.currency,
        status: i.status === "paid" || i.status === "open" || i.status === "void" ? i.status : "other",
        url: i.hosted_invoice_url ?? null,
        pdfUrl: i.invoice_pdf ?? null,
      }));
  }

  async chargeExtraEmails(c: Parameters<BillingProvider["chargeExtraEmails"]>[0]): Promise<void> {
    const line = { customer: c.customerId, currency: "usd", amount: c.cents, description: c.description };
    if (c.onNextBill && c.subscriptionId) {
      await this.stripe.invoiceItems.create({ ...line, subscription: c.subscriptionId }, { idempotencyKey: `item_${c.key}` });
      return;
    }
    const invoice = await this.stripe.invoices.create(
      { customer: c.customerId, collection_method: "charge_automatically", auto_advance: true, pending_invoice_items_behavior: "exclude" },
      { idempotencyKey: `invoice_${c.key}` },
    );
    await this.stripe.invoiceItems.create({ ...line, invoice: invoice.id! }, { idempotencyKey: `item_${c.key}` });
    await this.stripe.invoices.finalizeInvoice(invoice.id!, undefined, { idempotencyKey: `final_${c.key}` });
  }

  async startAgreedPlan(payer: Payer, plan: { id: string; name: string; cents: number; interval: Interval }): Promise<SubscriptionState> {
    if (!payer.email) throw new Error("The account has no owner email to send an invoice to.");
    const customer = await this.customer(payer);
    await this.stripe.customers.update(customer, { email: payer.email });
    const product = await this.stripe.products.create(
      { name: `rootmail ${plan.name}`, metadata: { custom_plan_id: plan.id } },
      { idempotencyKey: `agreed_product_${plan.id}` },
    );
    const sub = await this.stripe.subscriptions.create({
      customer,
      items: [{ price_data: { currency: "usd", product: product.id, unit_amount: plan.cents, recurring: { interval: plan.interval } } }],
      collection_method: "send_invoice",
      days_until_due: 30,
      metadata: { organization_id: payer.organizationId, rootmail_kind: "agreed", custom_plan_id: plan.id },
    });
    return readSubscription(sub);
  }

  async endNow(subscriptionId: string): Promise<void> {
    await this.stripe.subscriptions.cancel(subscriptionId);
  }

  async readEvent(rawBody: Buffer, signature: string): Promise<ProviderEvent> {
    if (!this.config.webhookSecret) throw new Error("STRIPE_WEBHOOK_SECRET is not set");
    const event = this.stripe.webhooks.constructEvent(rawBody, signature, this.config.webhookSecret);
    switch (event.type) {
      case "checkout.session.completed": {
        const id = idOf(event.data.object.subscription);
        return id ? this.subscriptionEvent(event.id, id) : { id: event.id, type: "ignored" };
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
        return this.subscriptionEvent(event.id, event.data.object.id);
      case "customer.subscription.deleted":
        return { id: event.id, type: "subscription", subscription: readSubscription(event.data.object) };
      case "invoice.paid": {
        const i = event.data.object;
        return { id: event.id, type: "paid", customerId: idOf(i.customer)!, cents: i.amount_paid, currency: i.currency, invoiceUrl: i.hosted_invoice_url ?? null };
      }
      case "invoice.payment_failed": {
        const i = event.data.object;
        return {
          id: event.id,
          type: "payment_failed",
          customerId: idOf(i.customer)!,
          subscriptionId: idOf(i.parent?.subscription_details?.subscription),
          cents: i.amount_due,
          invoiceUrl: i.hosted_invoice_url ?? null,
        };
      }
      default:
        return { id: event.id, type: "ignored" };
    }
  }

  /** Notices can arrive late or out of order, so read what is true now. */
  private async subscriptionEvent(id: string, subscriptionId: string): Promise<ProviderEvent> {
    const subscription = await this.getSubscription(subscriptionId);
    return subscription ? { id, type: "subscription", subscription } : { id, type: "ignored" };
  }
}
