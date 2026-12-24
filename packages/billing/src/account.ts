import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import {
  backToFreeEmail,
  BILLING_RULES,
  EMAILS_PER_BLOCK,
  EXTRA_EMAIL_CENTS_PER_1000,
  extraEmailCents,
  EXTRA_IDS,
  formatUsd,
  isPaidOrder,
  newId,
  paymentFailedEmail,
  type PlanEmail,
  sendSystemEmail,
} from "@rootmail/core";
import {
  activeClientCount,
  activeMemberCount,
  currentPeriod,
  customPlans,
  db,
  entitlementsFor,
  extrasForOrg,
  graceEndsAt,
  memberships,
  messages,
  type Organization,
  organizations,
  orgAddons,
  type PendingOrder,
  subTenants,
  usageRecords,
  users,
  workspaces,
} from "@rootmail/db";
import { billedClientsFor } from "./orders";
import type { BilledOrder, BillingProvider, SubscriptionState } from "./provider";

/**
 * What a plan means for an account, whoever takes the money.
 *
 * The provider tells us what is paid for; this file writes it down, keeps the
 * right clients and members active, and does the once-a-day work.
 */

// --- What is on the account now ------------------------------------------------

export async function currentOrder(org: Organization): Promise<BilledOrder> {
  return {
    blocks: org.transactionalBlocks,
    people: org.marketingContacts,
    billedClients: org.billedClients,
    extras: await extrasForOrg(org.id),
    route: org.billingRoute,
    interval: org.billingInterval === "year" ? "year" : "month",
    version: org.priceVersion ?? "",
  };
}

export async function ownerOf(organizationId: string): Promise<{ email: string; name: string | null } | null> {
  const [row] = await db
    .select({ email: users.email, name: users.name })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.role, "owner")))
    .orderBy(asc(memberships.createdAt))
    .limit(1);
  return row ?? null;
}

/** Account mail to the owner: a payment or a plan, never a pitch. */
export async function tellOwner(organizationId: string, write: (name: string | null) => PlanEmail): Promise<void> {
  const owner = await ownerOf(organizationId);
  if (!owner) return;
  const m = write(owner.name);
  await sendSystemEmail({ to: owner.email, subject: m.subject, html: m.html, text: m.text, cls: "transactional" });
}

export async function orgForSubscription(s: Pick<SubscriptionState, "id" | "customerId" | "organizationId">): Promise<Organization | null> {
  const [org] = await db
    .select()
    .from(organizations)
    .where(
      or(
        eq(organizations.billingSubscriptionId, s.id),
        eq(organizations.billingCustomerId, s.customerId),
        s.organizationId ? eq(organizations.id, s.organizationId) : undefined,
      ),
    )
    // The account that holds this very subscription wins over one that shares a customer.
    .orderBy(desc(sql`(${organizations.billingSubscriptionId} is not distinct from ${s.id})`))
    .limit(1);
  return org ?? null;
}

// --- Writing down what the provider says -----------------------------------------

export interface Applied {
  org: Organization;
  /** The account went from Free to Paid, or back. */
  becamePaid: boolean;
  becameFree: boolean;
}

/** Make the account match its subscription. Safe to run twice with the same news. */
export async function applySubscription(s: SubscriptionState, provider: BillingProvider["id"]): Promise<Applied | null> {
  const found = await orgForSubscription(s);
  if (!found || found.isInternal) return null;

  // News about a subscription this account no longer uses changes nothing.
  if (found.billingSubscriptionId && found.billingSubscriptionId !== s.id && s.status !== "active") return null;
  // A checkout that hasn't been paid yet gives nothing.
  if (s.status === "starting") return null;

  const ended = s.status === "ended";
  const agreed = s.order === null && !ended;
  const o = ended ? null : s.order;
  const wasPaid = isPaidOrder({ blocks: found.transactionalBlocks, people: found.marketingContacts });
  const isPaid = o !== null && isPaidOrder(o);

  const org = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(organizations)
      .set({
        billingProvider: provider,
        billingCustomerId: s.customerId,
        billingSubscriptionId: ended ? null : s.id,
        planStatus: ended ? "canceled" : s.status === "late" ? "past_due" : "active",
        currentPeriodEnd: ended ? null : s.currentPeriodEnd,
        pastDueSince: s.status === "late" ? (found.pastDueSince ?? new Date()) : null,
        ...(s.status === "late" ? {} : { pastDueNotices: 0 }),
        ...(agreed
          ? {}
          : {
              transactionalBlocks: o?.blocks ?? 0,
              marketingContacts: o?.people ?? 0,
              billedClients: o?.billedClients ?? 0,
              billingRoute: o?.route ?? "rootmail",
              billingInterval: o?.interval ?? "month",
              priceVersion: o?.version ?? null,
              paidSince: isPaid ? (found.paidSince ?? new Date()) : found.paidSince,
              pendingOrder: stillPending(found.pendingOrder ?? null, o, s) ? found.pendingOrder : null,
            }),
        updatedAt: new Date(),
      })
      .where(eq(organizations.id, found.id))
      .returning();

    if (!agreed) {
      // The subscription is the whole truth about extras, so the rows are replaced.
      await tx.delete(orgAddons).where(eq(orgAddons.organizationId, found.id));
      const extras = EXTRA_IDS.flatMap((id) => {
        const quantity = o?.extras[id] ?? 0;
        return quantity > 0 ? [{ id: newId("orgAddon"), organizationId: found.id, addonId: id, quantity }] : [];
      });
      if (extras.length) await tx.insert(orgAddons).values(extras);
    }
    return row;
  });

  if (!agreed) {
    await noteEmailsIncluded(org.id, (o?.blocks ?? 0) * EMAILS_PER_BLOCK);
    await syncDedicatedAddress(org, o?.extras.dedicated_ip ?? 0);
  }
  if (isPaid && s.status === "active") await reactivateAll(org.id);
  if (wasPaid && !isPaid && !agreed) await fitToPlan(org, found.pendingOrder?.keep);

  return { org, becamePaid: !wasPaid && isPaid, becameFree: wasPaid && !isPaid && !agreed };
}

/** Is the change the customer planned still ahead of them? */
function stillPending(p: PendingOrder | null, o: BilledOrder | null, s: SubscriptionState): boolean {
  if (!p || !o) return false;
  const goesFree = !isPaidOrder(p) && Object.keys(p.extras).length === 0;
  if (goesFree) return s.endsAtPeriodEnd;
  const arrived =
    p.blocks === o.blocks &&
    p.people === o.people &&
    p.interval === o.interval &&
    EXTRA_IDS.every((id) => (p.extras[id] ?? 0) === (o.extras[id] ?? 0));
  return !arrived;
}

/**
 * A dedicated address is a real one that a person warms up, so buying it asks
 * staff for it instead of pretending it is instant.
 */
async function syncDedicatedAddress(org: Organization, wanted: number): Promise<void> {
  const next =
    wanted > 0 && org.dedicatedIpStatus === "none" ? "requested" : wanted === 0 && org.dedicatedIpStatus === "requested" ? "none" : null;
  if (next) await db.update(organizations).set({ dedicatedIpStatus: next }).where(eq(organizations.id, org.id));
}

/** Remember the most emails a month included, so moving down is never charged for. */
export async function noteEmailsIncluded(organizationId: string, emails: number): Promise<void> {
  if (emails <= 0) return;
  await db
    .insert(usageRecords)
    .values({ id: newId("usage"), organizationId, period: currentPeriod(), emailsIncluded: emails })
    .onConflictDoUpdate({
      target: [usageRecords.organizationId, usageRecords.period],
      set: { emailsIncluded: sql`greatest(${usageRecords.emailsIncluded}, ${emails})`, updatedAt: new Date() },
    });
}

// --- Keeping the right clients and members active -----------------------------------

/** Bring back everything a smaller plan had set aside. */
export async function reactivateAll(organizationId: string): Promise<void> {
  const live = db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.organizationId, organizationId));
  await db.update(subTenants).set({ planPausedAt: null }).where(and(inArray(subTenants.workspaceId, live), isNotNull(subTenants.planPausedAt)));
  await db
    .update(memberships)
    .set({ planPausedAt: null })
    .where(and(eq(memberships.organizationId, organizationId), isNotNull(memberships.planPausedAt)));
}

/**
 * Set aside whatever doesn't fit. Nothing is deleted.
 *
 * The owner's own choice comes first. Without one we keep the clients that sent
 * most in the last 30 days, and the owners and longest-standing members.
 */
export async function fitToPlan(
  org: Organization,
  keep?: { clients: string[]; members: string[] },
): Promise<{ clients: number; members: number }> {
  const e = await entitlementsFor(org);
  const now = new Date();
  let clientsPaused = 0;
  let membersPaused = 0;

  if (e.clients !== null && (await activeClientCount(org.id)) > e.clients) {
    const month = new Date(now.getTime() - 30 * 86_400_000);
    const rows = await db
      .select({ id: subTenants.id, sent: sql<number>`count(${messages.id})::int` })
      .from(subTenants)
      .innerJoin(workspaces, eq(workspaces.id, subTenants.workspaceId))
      .leftJoin(messages, and(eq(messages.subTenantId, subTenants.id), gt(messages.createdAt, month)))
      .where(and(eq(workspaces.organizationId, org.id), ne(workspaces.environment, "test"), isNull(subTenants.planPausedAt)))
      .groupBy(subTenants.id)
      .orderBy(desc(sql`count(${messages.id})`), asc(subTenants.createdAt));
    const chosen = new Set(keep?.clients ?? []);
    const ordered = [...rows.filter((r) => chosen.has(r.id)), ...rows.filter((r) => !chosen.has(r.id))];
    const out = ordered.slice(e.clients).map((r) => r.id);
    if (out.length) await db.update(subTenants).set({ planPausedAt: now }).where(inArray(subTenants.id, out));
    clientsPaused = out.length;
  }

  if (e.members !== null && (await activeMemberCount(org.id)) > e.members) {
    const rows = await db
      .select({ id: memberships.id, role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.organizationId, org.id), eq(memberships.active, true), isNull(memberships.planPausedAt)))
      .orderBy(asc(memberships.createdAt));
    const chosen = new Set(keep?.members ?? []);
    const rank = (m: (typeof rows)[number]) => (m.role === "owner" ? 0 : chosen.has(m.id) ? 1 : 2);
    // An owner always gets in, however many there are, or nobody could pay again.
    const owners = rows.filter((m) => m.role === "owner").length;
    const out = [...rows].sort((a, b) => rank(a) - rank(b)).slice(Math.max(e.members, owners)).map((m) => m.id);
    if (out.length) await db.update(memberships).set({ planPausedAt: now }).where(inArray(memberships.id, out));
    membersPaused = out.length;
  }
  return { clients: clientsPaused, members: membersPaused };
}

// --- Once a day ---------------------------------------------------------------------

/** Charge for the clients an account really has, up or down. */
export async function matchClients(org: Organization, provider: BillingProvider): Promise<boolean> {
  if (!org.billingSubscriptionId || org.pendingOrder) return false;
  const order = await currentOrder(org);
  if (!isPaidOrder(order)) return false;
  const billedClients = billedClientsFor(await activeClientCount(org.id));
  if (billedClients === org.billedClients) return false;
  const state = await provider.changeClients(org.billingSubscriptionId, { ...order, billedClients });
  await applySubscription(state, provider.id);
  return true;
}

/**
 * Bill last month's extra emails, once.
 *
 * Counted from the most the plan included at any point that month, so an account
 * that moved down is never charged for mail it had already paid for.
 */
export async function billExtraEmails(provider: BillingProvider, now = new Date()): Promise<number> {
  const due = await db
    .select({ usage: usageRecords, org: organizations })
    .from(usageRecords)
    .innerJoin(organizations, eq(organizations.id, usageRecords.organizationId))
    .where(
      and(
        lt(usageRecords.period, currentPeriod(now)),
        isNull(usageRecords.extraBilledAt),
        gt(usageRecords.emailsIncluded, 0),
        gt(usageRecords.emailsSent, usageRecords.emailsIncluded),
        isNotNull(organizations.billingCustomerId),
        eq(organizations.isInternal, false),
      ),
    );
  let billed = 0;
  for (const { usage, org } of due) {
    const over = usage.emailsSent - usage.emailsIncluded;
    const [custom] = await db
      .select({ rate: customPlans.overagePer1000Cents })
      .from(customPlans)
      .where(and(eq(customPlans.organizationId, org.id), eq(customPlans.active, true)))
      .limit(1);
    const units = Math.ceil(over / 1_000);
    const cents = custom ? units * custom.rate : extraEmailCents(over);
    const month = new Date(`${usage.period}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
    if (cents > 0) {
      await provider.chargeExtraEmails({
        key: `extra_${org.id}_${usage.period}`,
        customerId: org.billingCustomerId!,
        subscriptionId: org.billingSubscriptionId,
        description: `${over.toLocaleString("en-US")} extra emails in ${month}, at ${formatUsd(custom?.rate ?? EXTRA_EMAIL_CENTS_PER_1000)} per 1,000`,
        cents,
        onNextBill: org.billingSubscriptionId !== null && org.billingInterval !== "year",
      });
      billed++;
    }
    await db
      .update(usageRecords)
      .set({ extraBilledAt: new Date(), overageReportedUnits: units })
      .where(eq(usageRecords.id, usage.id));
  }
  return billed;
}

/**
 * The three late-payment emails: the day it happens, half way through, and the
 * day the account moves to Free limits. Sent from here and not from each of the
 * provider's tries, so a card tried six times is still three emails.
 */
export async function chaseLatePayment(org: Organization, now = new Date()): Promise<number> {
  const freeOn = graceEndsAt(org.pastDueSince);
  if (!freeOn || !org.pastDueSince) return 0;
  const days = (now.getTime() - org.pastDueSince.getTime()) / 86_400_000;
  const due = now >= freeOn ? 3 : days >= BILLING_RULES.paymentGraceDays / 2 ? 2 : 1;

  if (due === 3) {
    const aside = await fitToPlan(org);
    if (org.pastDueNotices >= 3) return 0;
    if (!(await claimNotice(org.id, 3))) return 0;
    await tellOwner(org.id, (name) => backToFreeEmail(name, { why: "late", ...aside }));
    return 3;
  }
  if (org.pastDueNotices >= due || !(await claimNotice(org.id, due))) return 0;
  await tellOwner(org.id, (name) => paymentFailedEmail(name, { notice: due as 1 | 2, freeOn }));
  return due;
}

/** One sender wins, however many are looking at the same late account. */
async function claimNotice(organizationId: string, notice: number): Promise<boolean> {
  const rows = await db
    .update(organizations)
    .set({ pastDueNotices: notice })
    .where(and(eq(organizations.id, organizationId), lt(organizations.pastDueNotices, notice)))
    .returning({ id: organizations.id });
  return rows.length > 0;
}

export async function chaseLatePayments(now = new Date()): Promise<number> {
  const late = await db.select().from(organizations).where(isNotNull(organizations.pastDueSince));
  let moved = 0;
  for (const org of late) if ((await chaseLatePayment(org, now)) === 3) moved++;
  return moved;
}

/** Keep this month's included amount up to date for everyone paying. */
export async function noteEveryPlan(): Promise<void> {
  const paying = await db
    .select({ id: organizations.id, blocks: organizations.transactionalBlocks })
    .from(organizations)
    .where(gt(organizations.transactionalBlocks, 0));
  for (const o of paying) await noteEmailsIncluded(o.id, o.blocks * EMAILS_PER_BLOCK);
  const agreed = await db.select().from(customPlans).where(eq(customPlans.active, true));
  for (const c of agreed) if (c.allowOverage) await noteEmailsIncluded(c.organizationId, c.monthlyQuota);
}

export interface DailyBilling {
  extraEmailsBilled: number;
  clientsChanged: number;
  movedToFree: number;
}

export async function dailyBilling(provider: BillingProvider, log: (m: string) => void = console.warn): Promise<DailyBilling> {
  const out: DailyBilling = { extraEmailsBilled: 0, clientsChanged: 0, movedToFree: 0 };
  // Each part stands alone, so one provider hiccup doesn't hold up the rest.
  const part = async (name: string, run: () => Promise<void>) =>
    run().catch((err) => log(`[billing] ${name} failed: ${err instanceof Error ? err.message : String(err)}`));

  await part("extra emails", async () => void (out.extraEmailsBilled = await billExtraEmails(provider)));
  await part("this month's plans", noteEveryPlan);
  await part("late payments", async () => void (out.movedToFree = await chaseLatePayments()));
  await part("clients", async () => {
    const paying = await db.select().from(organizations).where(isNotNull(organizations.billingSubscriptionId));
    for (const org of paying) {
      await part(`clients for ${org.id}`, async () => {
        if (await matchClients(org, provider)) out.clientsChanged++;
      });
    }
  });
  return out;
}

