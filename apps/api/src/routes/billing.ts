import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  billFor,
  billingProvider,
  changePlan,
  type ChangeResult,
  currentOrder,
  keepPlan,
  previewChange,
  type WantedOrder,
} from "@rootmail/billing";
import {
  emailCents,
  env,
  Errors,
  EXTRA_IDS,
  openTryEnabled,
  ownRouteSandboxed,
  publicPriceList,
  purchasesOpen,
} from "@rootmail/core";
import { currentPeriod, db, graceEndsAt, nextUtcMonth, type Organization, organizations, routeToday } from "@rootmail/db";
import { loadOrg } from "../lib/features";
import { dashboardUrl, usageState } from "../lib/limits";
import { requirePermission } from "../lib/permissions";
import { parse } from "../lib/validate";

const extrasBody = z
  .object(Object.fromEntries(EXTRA_IDS.map((id) => [id, z.coerce.number().int().min(0).max(100).optional()])))
  .strict()
  .default({});
const orderBody = z.object({
  /** Blocks of 25,000 emails. */
  blocks: z.coerce.number().int().min(0).max(100_000).default(0),
  /** People to cover, in thousands: 0, 1000, 2000 and so on. */
  people: z.coerce.number().int().min(0).max(100_000_000).default(0),
  interval: z.enum(["month", "year"]).default("month"),
  extras: extrasBody,
});
const keepBody = z
  .object({ clients: z.array(z.string()).max(50).default([]), members: z.array(z.string()).max(50).default([]) })
  .optional();

/**
 * The daily limits an account really has while our own sending is held back,
 * read from the settings the limit is ENFORCED from, so no page can promise more.
 */
function betaLimits() {
  const perDay = env.ROOTMAIL_ROUTE_DAILY_CAP;
  return {
    active: env.BETA_INVITE_REQUIRED === "true",
    // One number for everyone on Rootmail's setup. The two names are what the
    // sites built before this read.
    daily_send_cap: perDay,
    open_try: openTryEnabled() && ownRouteSandboxed(),
    open_try_daily_send_cap: perDay,
    shared_send_cap: env.ROOTMAIL_ROUTE_SHARED_CAP,
  };
}

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;

export async function billingPayload(org: Organization) {
  const [state, order] = await Promise.all([usageState(org), currentOrder(org)]);
  const { entitlements: e, usage } = state;
  const plan = { blocks: order.blocks, people: order.people, clients: state.clients, extras: order.extras, route: order.route };
  const bill = billFor(plan, order.interval);
  const defaultLimit = emailCents(order.blocks, order.route);
  return {
    object: "billing" as const,
    organization_id: org.id,
    purchases_open: purchasesOpen(),
    plan: {
      standing: e.standing,
      paid: e.paid,
      route: e.ownProviderActive ? ("own" as const) : ("rootmail" as const),
      blocks: order.blocks,
      people: order.people,
      interval: order.interval,
      extras: order.extras,
      renews_at: iso(org.currentPeriodEnd),
      /** A smaller plan, or Free, on its way at the end of the period. */
      pending: org.pendingOrder
        ? {
            blocks: org.pendingOrder.blocks,
            people: org.pendingOrder.people,
            interval: org.pendingOrder.interval,
            extras: org.pendingOrder.extras,
            starts_at: iso(org.currentPeriodEnd),
          }
        : null,
      late: org.pastDueSince ? { since: iso(org.pastDueSince), free_limits_at: iso(graceEndsAt(org.pastDueSince)) } : null,
    },
    /** null = no limit. */
    limits: {
      emails: e.emails,
      extra_emails: e.extraEmails,
      emails_per_day: e.emailsPerDay,
      daily_reason: e.dailyReason,
      people: e.people,
      marketing_emails: e.marketingEmails,
      marketing_emails_per_day: e.marketingPerDay,
      /** Both kinds together, through Rootmail's setup. */
      rootmail_per_day: e.rootmailPerDay,
      clients: e.clients,
      members: e.members,
      workspaces: e.workspaces,
      assistant_questions: e.assistantQuestions,
      footer: e.footer,
    },
    usage: {
      period: currentPeriod(),
      resets_at: iso(nextUtcMonth()),
      emails: usage.emails,
      emails_today: usage.emailsToday,
      marketing_emails: usage.marketing,
      marketing_emails_today: usage.marketingToday,
      rootmail_today: routeToday(usage),
      people: state.people,
      clients: state.clients,
      members: state.members,
      assistant_questions: usage.questions,
      extra_emails: state.extraEmails,
      extra_cents: state.extraCents,
    },
    bill: { interval: order.interval, lines: bill.lines, cents: bill.cents },
    spending_limit: {
      cents: org.spendingLimitCents ?? defaultLimit,
      default_cents: defaultLimit,
      is_default: org.spendingLimitCents === null,
    },
    has_card: org.billingCustomerId !== null,
    beta: betaLimits(),
  };
}

function changeResponse(r: ChangeResult) {
  if (r.state !== "checkout") {
    return { object: "plan_change" as const, state: r.state, later_at: r.state === "changed" ? iso(r.later) : null };
  }
  return {
    object: "plan_change" as const,
    state: "checkout" as const,
    checkout:
      r.checkout.kind === "embedded"
        ? { kind: "embedded" as const, client_secret: r.checkout.clientSecret, publishable_key: r.checkout.publishableKey }
        : { kind: "redirect" as const, url: r.checkout.url },
  };
}

export async function billingRoutes(app: FastifyInstance): Promise<void> {
  // The price list, for anyone (no auth, see PUBLIC_PREFIXES).
  app.get("/v1/pricing", async (_req, reply) => {
    // The developers site asks from the browser. Public, and holds no secrets.
    reply.header("access-control-allow-origin", "*");
    return { object: "pricing" as const, ...publicPriceList(), beta: betaLimits() };
  });

  app.get("/v1/billing", async (req) => billingPayload(await loadOrg(req)));

  // What a change costs today, what waits, and the bill afterwards. Changes nothing.
  app.post("/v1/billing/preview", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const p = await previewChange(org, parse(orderBody, req.body) as WantedOrder, billingProvider());
    return {
      object: "plan_preview" as const,
      today_cents: p.today,
      starts_now: p.startsNow,
      later_at: iso(p.laterOn),
      bill: { interval: p.interval, lines: p.lines, cents: p.cents },
    };
  });

  // Become this order. More starts today, less waits for the end of the period.
  // An order of nothing cancels.
  app.post("/v1/billing/change", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const { order, keep } = parse(z.object({ order: orderBody, keep: keepBody }), req.body);
    try {
      return changeResponse(
        await changePlan(org, order as WantedOrder, {
          provider: billingProvider(),
          returnUrl: dashboardUrl("/billing?done=1"),
          keep,
        }),
      );
    } catch (err) {
      throw paymentTrouble(err, req.log);
    }
  });

  // Undo a smaller plan or a cancellation before it happens.
  app.post("/v1/billing/keep", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    try {
      await keepPlan(org, billingProvider());
    } catch (err) {
      throw paymentTrouble(err, req.log);
    }
    return billingPayload(await loadOrg(req));
  });

  // The most the owner will pay for extra emails in a month. null = the default.
  app.put("/v1/billing/spending-limit", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const { cents } = parse(z.object({ cents: z.number().int().min(0).max(10_000_000).nullable() }), req.body);
    const [updated] = await db
      .update(organizations)
      .set({ spendingLimitCents: cents, updatedAt: new Date() })
      .where(eq(organizations.id, org.id))
      .returning();
    return billingPayload(updated);
  });

  app.get("/v1/billing/invoices", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    const rows = org.billingCustomerId ? await billingProvider().invoices(org.billingCustomerId) : [];
    return {
      object: "list" as const,
      data: rows.map((i) => ({
        id: i.id,
        number: i.number,
        created_at: iso(i.createdAt),
        cents: i.cents,
        currency: i.currency,
        status: i.status,
        url: i.url,
        pdf_url: i.pdfUrl,
      })),
    };
  });

  // A page at the payment provider where the card is changed.
  app.post("/v1/billing/card", async (req) => {
    const org = await loadOrg(req);
    await requirePermission(req, "billing.manage");
    if (!org.billingCustomerId) throw Errors.badRequest("There's no card on this account yet. One is added when you choose a plan.");
    try {
      return { object: "card_page" as const, url: await billingProvider().cardPageUrl(org.billingCustomerId, dashboardUrl("/billing")) };
    } catch (err) {
      throw paymentTrouble(err, req.log);
    }
  });
}

/** Our own refusals pass through. Anything from the provider becomes one honest line. */
function paymentTrouble(err: unknown, log: { error: (o: object, m: string) => void }): unknown {
  if (err instanceof Error && err.name === "AppError") return err;
  log.error({ err }, "payment provider call failed");
  const declined = (err as { type?: string })?.type === "StripeCardError";
  return Errors.badRequest(
    declined
      ? "Your card was refused, so nothing has changed. Try another card."
      : "We couldn't reach our payment provider, so nothing has changed. Try again in a minute.",
  );
}
