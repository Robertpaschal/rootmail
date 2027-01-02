/**
 * The price list. The ONE place a price, an included amount or an extra is
 * written down. The API, the worker, the website, the dashboard, the staff
 * console, the docs and the emails all read it from here.
 *
 * What it means and why: page 6 of the Rootmail documentation ("Plans, prices,
 * limits and billing"). A price changes there first, then here.
 *
 * Pure data and arithmetic: no environment, no database, no payment provider,
 * so a browser bundle can import it (`@rootmail/core/pricing`). Money is whole
 * US cents throughout; only `formatUsd` turns it into dollars.
 */

/** Stamped on a customer's subscription, so an old price can be kept for them. */
export const PRICE_LIST_VERSION = "2026-12";

/** Months not charged when paying for a year. */
export const YEARLY_FREE_MONTHS = 2;

/**
 * Who delivers the mail, which decides the price: Rootmail's own Amazon account,
 * or the customer's own Amazon or Mailgun account, where they already pay for
 * delivery.
 */
export const BILLING_ROUTES = ["rootmail", "own"] as const;
export type BillingRoute = (typeof BILLING_ROUTES)[number];

/** A step in a graduated price: units up to `upTo` cost `cents` each. */
export interface PriceStep {
  upTo: number;
  cents: number;
}

// --- Emails: product mail, bought in blocks -----------------------------------
export const EMAILS_PER_BLOCK = 25_000;
export const EMAIL_STEPS: Record<BillingRoute, readonly PriceStep[]> = {
  rootmail: [
    { upTo: 4, cents: 800 },
    { upTo: 20, cents: 700 },
    { upTo: 80, cents: 600 },
  ],
  own: [
    { upTo: 4, cents: 400 },
    { upTo: 20, cents: 350 },
    { upTo: 80, cents: 300 },
  ],
};
/** Each 1,000 emails past the blocks bought. */
export const EXTRA_EMAIL_CENTS_PER_1000 = 40;

// --- People: marketing, bought by how many different people can receive it ----
export const PEOPLE_UNIT = 1_000;
export const PEOPLE_STEPS: Record<BillingRoute, readonly PriceStep[]> = {
  // `upTo` counts units of 1,000 people.
  rootmail: [
    { upTo: 10, cents: 800 },
    { upTo: 50, cents: 500 },
    { upTo: 250, cents: 350 },
  ],
  own: [
    { upTo: 10, cents: 300 },
    { upTo: 250, cents: 100 },
  ],
};

// --- Clients: each customer's customer, with a domain of their own ------------
export const CLIENT_CENTS = 100;
/** The clients line never costs more than this a month. */
export const CLIENTS_CEILING_CENTS = 4_000;

// --- What each plan holds -----------------------------------------------------
export interface PlanLimits {
  /** Product emails a month. */
  emails: number;
  /** Product emails a day; null = no daily limit. */
  emailsPerDay: number | null;
  /** Different people who can receive marketing. */
  people: number;
  marketingEmails: number;
  clients: number;
  members: number;
  /** Live workspaces. The Sandbox never counts. */
  workspaces: number;
  assistantQuestions: number;
  /** Live mail carries "Sent with rootmail". */
  footer: boolean;
}

export const FREE_LIMITS: Readonly<PlanLimits> = {
  emails: 3_000,
  emailsPerDay: 500,
  people: 500,
  marketingEmails: 1_000,
  clients: 3,
  members: 2,
  workspaces: 1,
  assistantQuestions: 10,
  footer: true,
};

/**
 * What Rootmail's own setup takes while Amazon holds it at 200 emails in any 24
 * hours. Nobody's plan: it goes the day Amazon lifts that. The environment can
 * change what is enforced (ROOTMAIL_ROUTE_DAILY_CAP, ROOTMAIL_ROUTE_SHARED_CAP).
 */
export const OUR_SETUP_TODAY = {
  /** Each account, both kinds of mail together, a day. */
  perAccount: 25,
  /** Everyone together, in any 24 hours. */
  everyone: 150,
} as const;

export const PAID = {
  /** Clients in the price before the per-client charge starts. */
  clientsIncluded: 10,
  /** Marketing emails a month for each person paid for. */
  marketingEmailsPerPerson: 15,
  /** Not sold and not a paywall: a guard against abuse, raised on request. */
  members: 100,
  workspaces: 100,
  assistantQuestions: 10,
  /** A new account's daily ceiling, per block, for its first days. */
  newAccountDays: 30,
  newAccountEmailsPerDayPerBlock: 5_000,
} as const;

/** Past these the price is agreed with the customer and set by staff. */
export const SELF_SERVE_MAX = {
  blocks: EMAIL_STEPS.rootmail[EMAIL_STEPS.rootmail.length - 1].upTo,
  people: PEOPLE_STEPS.rootmail[PEOPLE_STEPS.rootmail.length - 1].upTo * PEOPLE_UNIT,
  clients: 1_000,
} as const;

/** No agreed price goes under this for 1,000 emails on Rootmail's account. */
export const CUSTOM_FLOOR_CENTS_PER_1000 = 24;

// --- Extras: only what costs real money or work --------------------------------
export const EXTRA_IDS = ["dedicated_ip", "sso_scim", "compliance", "assistant_pack"] as const;
export type ExtraId = (typeof EXTRA_IDS)[number];

export interface Extra {
  id: ExtraId;
  name: string;
  description: string;
  cents: number;
  /** What one of them is, as a reader counts it. */
  unit: string;
  /** 1 = on or off. null = as many as wanted. */
  max: number | null;
  /** Blocks needed before it makes sense to sell. */
  minBlocks?: number;
  /** Only means something on Rootmail's own route. */
  rootmailRouteOnly?: boolean;
}

export const EXTRAS: Record<ExtraId, Extra> = {
  dedicated_ip: {
    id: "dedicated_ip",
    name: "Dedicated sending address",
    description: "An IP address only you send from, so its reputation is yours alone. We warm it up by hand.",
    cents: 4_900,
    unit: "address",
    max: null,
    minBlocks: 4,
    rootmailRouteOnly: true,
  },
  sso_scim: {
    id: "sso_scim",
    name: "Company sign-in",
    description: "Sign in through Okta, Microsoft Entra or Google Workspace. People who leave lose access on their own.",
    cents: 4_000,
    unit: "company",
    max: 1,
  },
  compliance: {
    id: "compliance",
    name: "Compliance pack",
    description: "Signed exports over any dates, and rules that delete old mail for you. Proof of a single message is always included.",
    cents: 2_500,
    unit: "company",
    max: 1,
  },
  assistant_pack: {
    id: "assistant_pack",
    name: "100 more assistant questions",
    description: "Ask it to write, look things up and explain your numbers.",
    cents: 1_500,
    unit: "pack",
    max: null,
  },
};
export const ASSISTANT_PACK_QUESTIONS = 100;

// --- What happens around a payment --------------------------------------------
export const BILLING_RULES = {
  /** Days a failed card is retried with everything still working. */
  paymentGraceDays: 14,
  firstPaymentRefundDays: 14,
  priceNoticeDays: 30,
  /** A price rise reaches an existing customer this long after it is set. */
  priceHeldMonths: 12,
  exportDaysAfterClosing: 30,
  warnAtPercent: [80, 100],
} as const;

// --- Arithmetic ----------------------------------------------------------------
/** Each unit is charged by its own place in the order, so more never costs less. */
export function steppedCents(steps: readonly PriceStep[], units: number): number {
  let total = 0;
  let from = 0;
  for (const step of steps) {
    if (units <= from) break;
    total += (Math.min(units, step.upTo) - from) * step.cents;
    from = step.upTo;
  }
  if (units > from) total += (units - from) * steps[steps.length - 1].cents;
  return total;
}

export function emailCents(blocks: number, route: BillingRoute = "rootmail"): number {
  return steppedCents(EMAIL_STEPS[route], Math.max(0, Math.floor(blocks)));
}

/** People are sold in thousands; a part of a thousand is charged as a whole one. */
export function peopleCents(people: number, route: BillingRoute = "rootmail"): number {
  return steppedCents(PEOPLE_STEPS[route], Math.ceil(Math.max(0, people) / PEOPLE_UNIT));
}

export function clientCents(clients: number): number {
  return Math.min(CLIENTS_CEILING_CENTS, Math.max(0, clients - PAID.clientsIncluded) * CLIENT_CENTS);
}

/**
 * How many emails one message counts as. Amazon charges for the weight of
 * attachments, so each megabyte past the first counts as one more.
 */
export function emailsForBytes(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / 1_048_576));
}

export function blocksForEmails(emails: number): number {
  return Math.max(0, Math.ceil(emails / EMAILS_PER_BLOCK));
}

/** What a customer has chosen. Everything a bill or a limit needs, and no more. */
export interface PlanOrder {
  blocks: number;
  /** People paid for; 0 = the free amount. */
  people: number;
  /** Active clients right now. */
  clients: number;
  extras?: Partial<Record<ExtraId, number>>;
  route?: BillingRoute;
}

/** Buying either meter makes the account Paid; the other stays free until needed. */
export function isPaidOrder(o: Pick<PlanOrder, "blocks" | "people">): boolean {
  return o.blocks > 0 || o.people > 0;
}

export interface BillLine {
  id: "emails" | "people" | "clients" | ExtraId;
  label: string;
  detail: string;
  cents: number;
}

/** The monthly bill, line by line. The same lines are shown, charged and emailed. */
export function billLines(o: PlanOrder): BillLine[] {
  const route = o.route ?? "rootmail";
  const lines: BillLine[] = [];
  if (o.blocks > 0) {
    lines.push({
      id: "emails",
      label: "Emails",
      detail: `${(o.blocks * EMAILS_PER_BLOCK).toLocaleString("en-US")} a month`,
      cents: emailCents(o.blocks, route),
    });
  }
  if (o.people > 0) {
    lines.push({
      id: "people",
      label: "People",
      detail: `up to ${o.people.toLocaleString("en-US")}`,
      cents: peopleCents(o.people, route),
    });
  }
  if (isPaidOrder(o) && o.clients > PAID.clientsIncluded) {
    lines.push({
      id: "clients",
      label: "Clients",
      detail: `${o.clients.toLocaleString("en-US")}, ${PAID.clientsIncluded} included`,
      cents: clientCents(o.clients),
    });
  }
  for (const id of EXTRA_IDS) {
    const n = Math.max(0, Math.floor(o.extras?.[id] ?? 0));
    if (n === 0) continue;
    lines.push({
      id,
      label: id === "assistant_pack" ? "Assistant questions" : EXTRAS[id].name,
      detail:
        id === "assistant_pack" ? `${(n * ASSISTANT_PACK_QUESTIONS).toLocaleString("en-US")} more` : EXTRAS[id].max === 1 ? "On" : `${n} address${n === 1 ? "" : "es"}`,
      cents: n * EXTRAS[id].cents,
    });
  }
  return lines;
}

export function monthlyCents(o: PlanOrder): number {
  return billLines(o).reduce((sum, l) => sum + l.cents, 0);
}

export function yearlyCents(monthly: number): number {
  return monthly * (12 - YEARLY_FREE_MONTHS);
}

/** Started thousands past the plan, at the extra-email rate. */
export function extraEmailCents(over: number): number {
  return Math.ceil(Math.max(0, over) / 1_000) * EXTRA_EMAIL_CENTS_PER_1000;
}

/**
 * How many emails past the plan the spending limit allows. Unset (`null`) means
 * the price of the customer's own blocks, so a bill can't more than double by
 * surprise. 0 turns extra emails off.
 */
export function extraEmailsAllowed(
  o: Pick<PlanOrder, "blocks" | "route">,
  spendingLimitCents: number | null | undefined,
): number {
  if (o.blocks <= 0) return 0;
  const limit = spendingLimitCents ?? emailCents(o.blocks, o.route);
  return Math.floor(limit / EXTRA_EMAIL_CENTS_PER_1000) * 1_000;
}

/** What an order entitles the account to. */
export function limitsForOrder(o: Pick<PlanOrder, "blocks" | "people" | "extras">): PlanLimits {
  const questions = Math.max(0, o.extras?.assistant_pack ?? 0) * ASSISTANT_PACK_QUESTIONS;
  if (!isPaidOrder(o)) {
    return { ...FREE_LIMITS, assistantQuestions: FREE_LIMITS.assistantQuestions + questions };
  }
  return {
    emails: o.blocks > 0 ? o.blocks * EMAILS_PER_BLOCK : FREE_LIMITS.emails,
    emailsPerDay: o.blocks > 0 ? null : FREE_LIMITS.emailsPerDay,
    people: o.people > 0 ? o.people : FREE_LIMITS.people,
    marketingEmails: o.people > 0 ? o.people * PAID.marketingEmailsPerPerson : FREE_LIMITS.marketingEmails,
    clients: SELF_SERVE_MAX.clients,
    members: PAID.members,
    workspaces: PAID.workspaces,
    assistantQuestions: PAID.assistantQuestions + questions,
    footer: false,
  };
}

/** "$8", "$3.50", "$1,234": no cents when there are none. */
export function formatUsd(cents: number): string {
  const whole = cents % 100 === 0;
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

/** The whole list as plain JSON: what `GET /v1/pricing` serves. */
export function publicPriceList() {
  return {
    version: PRICE_LIST_VERSION,
    currency: "usd" as const,
    yearly_free_months: YEARLY_FREE_MONTHS,
    emails: { per_block: EMAILS_PER_BLOCK, steps: EMAIL_STEPS, extra_cents_per_1000: EXTRA_EMAIL_CENTS_PER_1000, max_blocks: SELF_SERVE_MAX.blocks },
    people: { unit: PEOPLE_UNIT, steps: PEOPLE_STEPS, marketing_emails_each: PAID.marketingEmailsPerPerson, max: SELF_SERVE_MAX.people },
    clients: { included_free: FREE_LIMITS.clients, included_paid: PAID.clientsIncluded, cents_each: CLIENT_CENTS, ceiling_cents: CLIENTS_CEILING_CENTS, max: SELF_SERVE_MAX.clients },
    free: FREE_LIMITS,
    paid: PAID,
    extras: EXTRA_IDS.map((id) => EXTRAS[id]),
    rules: BILLING_RULES,
  };
}
export type PublicPriceList = ReturnType<typeof publicPriceList>;
