/**
 * Put the price list at Stripe.
 *
 *   pnpm prices:sync            show what is missing, change nothing
 *   pnpm prices:sync --create   create the missing prices
 *
 * A price that exists is never edited, because customers may be paying it. A new
 * price is a new PRICE_LIST_VERSION in packages/core/src/pricing.ts, then this.
 */
import { stripeClient } from "../index";
import { StripeProvider } from "../stripe";

const stripe = stripeClient();
if (!stripe) {
  console.log("STRIPE_SECRET_KEY is not set, so there is nothing to compare with.");
  process.exit(0);
}
const provider = new StripeProvider(stripe, {});
const create = process.argv.includes("--create");
const missing = await provider.missingPrices();
if (missing.length === 0) console.log("Every price is at Stripe.");
else if (!create) console.log(`Missing at Stripe:\n  ${missing.join("\n  ")}\nRun again with --create to add them.`);
else console.log(`Created:\n  ${(await provider.syncPrices()).created.join("\n  ")}`);
