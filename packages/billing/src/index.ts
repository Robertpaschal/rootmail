import Stripe from "stripe";
import { env } from "@rootmail/core";
import { LocalProvider } from "./local";
import type { BillingProvider } from "./provider";
import { StripeProvider } from "./stripe";

export * from "./account";
export * from "./change";
export * from "./orders";
export * from "./provider";
export { LocalProvider } from "./local";
export { itemsFor, lookupKey, readSubscription, StripeProvider, wantedPrices } from "./stripe";

let provider: BillingProvider | undefined;

/** Whoever takes the money here. Without a key nobody does, and changes apply at once. */
export function billingProvider(): BillingProvider {
  provider ??= env.STRIPE_SECRET_KEY
    ? new StripeProvider(new Stripe(env.STRIPE_SECRET_KEY), {
        publishableKey: env.STRIPE_PUBLISHABLE_KEY,
        webhookSecret: env.STRIPE_WEBHOOK_SECRET,
        collectTax: env.STRIPE_COLLECT_TAX === "true",
      })
    : new LocalProvider();
  return provider;
}

/** Swap the provider in a test. */
export function useBillingProvider(p: BillingProvider | undefined): void {
  provider = p;
}
