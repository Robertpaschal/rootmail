import type { BilledOrder, BillingProvider, Payer, SubscriptionState } from "./provider";

/**
 * No payment at all, for development and self-hosting: every change applies at
 * once and nothing is charged. It never sells anything in production, where
 * `purchasesOpen()` needs a live key.
 */
export class LocalProvider implements BillingProvider {
  readonly id = "local" as const;
  private subs = new Map<string, SubscriptionState>();

  /** The state a purchase leaves behind, for the caller to apply. */
  started(payer: Payer, order: BilledOrder): SubscriptionState {
    const end = new Date();
    end.setUTCMonth(end.getUTCMonth() + (order.interval === "year" ? 12 : 1));
    const state: SubscriptionState = {
      id: `local_${payer.organizationId}`,
      customerId: `local_${payer.organizationId}`,
      organizationId: payer.organizationId,
      status: "active",
      order,
      currentPeriodEnd: end,
      endsAtPeriodEnd: false,
    };
    this.subs.set(state.id, state);
    return state;
  }
  private get(id: string): SubscriptionState {
    return (
      this.subs.get(id) ?? {
        id,
        customerId: id,
        organizationId: id.replace(/^local_/, ""),
        status: "active",
        order: null,
        currentPeriodEnd: null,
        endsAtPeriodEnd: false,
      }
    );
  }
  private set(s: SubscriptionState): SubscriptionState {
    this.subs.set(s.id, s);
    return s;
  }

  async startCheckout() {
    return { kind: "done" as const };
  }
  async previewNow() {
    return 0;
  }
  async changeNow(id: string, order: BilledOrder) {
    return this.set({ ...this.get(id), order, endsAtPeriodEnd: false });
  }
  async changeClients(id: string, order: BilledOrder) {
    return this.set({ ...this.get(id), order });
  }
  async changeAtPeriodEnd(id: string) {
    return this.set({ ...this.get(id), endsAtPeriodEnd: false });
  }
  async endAtPeriodEnd(id: string) {
    return this.set({ ...this.get(id), endsAtPeriodEnd: true });
  }
  async keepAsIs(id: string) {
    return this.set({ ...this.get(id), endsAtPeriodEnd: false });
  }
  async getSubscription(id: string) {
    return this.subs.get(id) ?? null;
  }
  async cardPageUrl(_customerId: string, returnUrl: string) {
    return returnUrl;
  }
  async invoices() {
    return [];
  }
  async chargeExtraEmails() {}
  async startAgreedPlan(payer: Payer) {
    return this.set({ ...this.get(`local_${payer.organizationId}`), order: null });
  }
  async endNow(id: string) {
    this.subs.delete(id);
  }
  async readEvent(): Promise<never> {
    throw new Error("The local provider sends no notices");
  }
}
