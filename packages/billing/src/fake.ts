import type { BilledOrder, BillingProvider, CheckoutStart, Payer, ProviderEvent, SubscriptionState } from "./provider";

/** A provider for tests: keeps its books in memory and remembers every call. */
export class FakeProvider implements BillingProvider {
  readonly id = "stripe" as const;
  subs = new Map<string, SubscriptionState>();
  calls: { what: string; [k: string]: unknown }[] = [];
  checkouts: { payer: Payer; order: BilledOrder }[] = [];
  charges = new Map<string, { cents: number; description: string; onNextBill: boolean }>();
  planned = new Map<string, BilledOrder>();
  periodEnd = new Date(Date.now() + 20 * 86_400_000);

  private save(id: string, change: Partial<SubscriptionState>, what: string): SubscriptionState {
    const s = { ...this.subs.get(id)!, ...change };
    this.subs.set(id, s);
    this.calls.push({ what, order: s.order });
    return s;
  }
  async startCheckout(payer: Payer, order: BilledOrder): Promise<CheckoutStart> {
    this.checkouts.push({ payer, order });
    this.calls.push({ what: "checkout", order });
    return { kind: "embedded", clientSecret: "secret", publishableKey: "pk" };
  }
  /** The customer pays on the checkout that was opened last. */
  pay(): SubscriptionState {
    const c = this.checkouts.at(-1)!;
    const s: SubscriptionState = {
      id: `sub_${c.payer.organizationId}_${this.checkouts.length}`,
      customerId: c.payer.customerId ?? `cus_${c.payer.organizationId}`,
      organizationId: c.payer.organizationId,
      status: "active",
      order: c.order,
      currentPeriodEnd: this.periodEnd,
      endsAtPeriodEnd: false,
    };
    this.subs.set(s.id, s);
    return s;
  }
  /** Time passes: whatever was planned for the end of the period happens. */
  renew(id: string): SubscriptionState {
    const s = this.subs.get(id)!;
    const next = this.planned.get(id);
    this.planned.delete(id);
    const after: SubscriptionState = s.endsAtPeriodEnd
      ? { ...s, status: "ended", endsAtPeriodEnd: false }
      : { ...s, order: next ?? s.order };
    this.subs.set(id, after);
    return after;
  }
  async previewNow() {
    return 1_234;
  }
  async changeNow(id: string, order: BilledOrder) {
    this.planned.delete(id);
    return this.save(id, { order, endsAtPeriodEnd: false }, "changeNow");
  }
  async changeClients(id: string, order: BilledOrder) {
    return this.save(id, { order }, "changeClients");
  }
  async changeAtPeriodEnd(id: string, order: BilledOrder) {
    this.planned.set(id, order);
    return this.save(id, { endsAtPeriodEnd: false }, "changeAtPeriodEnd");
  }
  async endAtPeriodEnd(id: string) {
    this.planned.delete(id);
    return this.save(id, { endsAtPeriodEnd: true }, "endAtPeriodEnd");
  }
  async keepAsIs(id: string) {
    this.planned.delete(id);
    return this.save(id, { endsAtPeriodEnd: false }, "keepAsIs");
  }
  async getSubscription(id: string) {
    return this.subs.get(id) ?? null;
  }
  async cardPageUrl() {
    return "https://pay.example/card";
  }
  async invoices() {
    return [];
  }
  async chargeExtraEmails(c: Parameters<BillingProvider["chargeExtraEmails"]>[0]) {
    this.calls.push({ what: "charge", key: c.key });
    if (!this.charges.has(c.key)) this.charges.set(c.key, { cents: c.cents, description: c.description, onNextBill: c.onNextBill });
  }
  async startAgreedPlan(payer: Payer) {
    const s: SubscriptionState = {
      id: `agreed_${payer.organizationId}`,
      customerId: `cus_${payer.organizationId}`,
      organizationId: payer.organizationId,
      status: "active",
      order: null,
      currentPeriodEnd: this.periodEnd,
      endsAtPeriodEnd: false,
    };
    this.subs.set(s.id, s);
    return s;
  }
  async endNow(id: string) {
    this.save(id, { status: "ended" }, "endNow");
  }
  async readEvent(raw: Buffer): Promise<ProviderEvent> {
    return JSON.parse(raw.toString(), (k, v) =>
      k === "currentPeriodEnd" && typeof v === "string" ? new Date(v) : v,
    ) as ProviderEvent;
  }
}
