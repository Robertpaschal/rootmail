import { and, eq, isNull, ne, sql } from "drizzle-orm";
import {
  BILLING_RULES,
  type BillingRoute,
  BYO_SMTP_DAILY_CAP,
  env,
  EXTRA_IDS,
  type ExtraId,
  extraEmailsAllowed,
  FREE_LIMITS,
  heldOnOurRoute,
  isPaidOrder,
  limitsForOrder,
  PAID,
  type PlanOrder,
} from "@rootmail/core";
import { db } from "./client";
import {
  contacts,
  customPlans,
  type CustomPlan,
  listContacts,
  lists,
  memberships,
  orgAddons,
  type Organization,
  organizations,
  subTenants,
  suppressions,
  workspaces,
} from "./schema";
import { byoStateForOrg } from "./sending-access";
import { audienceMembers, isSegment } from "./segments";

/**
 * What an account may do right now.
 *
 * The one resolver. The API reads it before it accepts work and the worker
 * reads it again before a step that was queued days ago, so the two can't
 * disagree. Prices and included amounts come from `@rootmail/core/pricing`;
 * this file only decides which of them apply to an account.
 */

/** Why these limits apply. Also what a screen names the plan. */
export type Standing =
  | "internal" // rootmail's own account: counted, never blocked, never billed
  | "beta" // a tester: every feature, a small daily send limit
  | "custom" // a price agreed with staff
  | "paid"
  | "late" // a payment has been owed past the grace period: Free limits
  | "free";

/** `null` in any number below means no limit. */
export interface Entitlements {
  standing: Standing;
  paid: boolean;
  route: BillingRoute;
  /** The customer's own Amazon or Mailgun account is connected and in use. */
  ownProviderActive: boolean;
  blocks: number;
  extras: Partial<Record<ExtraId, number>>;
  /** Emails a month in the price. */
  emails: number | null;
  /** Emails past that before the spending limit stops them. */
  extraEmails: number | null;
  emailsPerDay: number | null;
  /** Both kinds of mail together that may leave through Rootmail's setup in a day. */
  rootmailPerDay: number | null;
  /** Everyone held on Rootmail's setup shares this over any 24 hours. Null = not one of them. */
  rootmailShared: number | null;
  people: number | null;
  marketingEmails: number | null;
  marketingPerDay: number | null;
  clients: number | null;
  members: number | null;
  workspaces: number | null;
  assistantQuestions: number | null;
  footer: boolean;
  /** Why the daily limit is what it is, so the message can say so. */
  dailyReason: "free" | "beta" | "open_try" | "new_account" | "own_smtp" | "own_disconnected" | null;
}

/** The columns the resolver reads; every caller already holds the whole row. */
export type EntitledOrg = Pick<
  Organization,
  | "id"
  | "isInternal"
  | "isBeta"
  | "transactionalBlocks"
  | "marketingContacts"
  | "billingRoute"
  | "spendingLimitCents"
  | "paidSince"
  | "pastDueSince"
  | "limitOverrides"
>;

export interface EntitlementFacts {
  extras?: Partial<Record<ExtraId, number>>;
  custom?: CustomPlan | null;
  ownProvider?: "ses" | "mailgun" | "smtp" | null;
  now?: Date;
}

const DAY_MS = 86_400_000;
const unlimitedIfMinusOne = (n: number): number | null => (n < 0 ? null : n);
const smaller = (a: number | null, b: number | null): number | null =>
  a === null ? b : b === null ? a : Math.min(a, b);

/** The day a late account drops to Free limits, or null when nothing is owed. */
export function graceEndsAt(pastDueSince: Date | null): Date | null {
  return pastDueSince ? new Date(pastDueSince.getTime() + BILLING_RULES.paymentGraceDays * DAY_MS) : null;
}

/** What these facts entitle an account to. Pure, so every rule can be tested. */
export function resolveEntitlements(org: EntitledOrg, facts: EntitlementFacts = {}): Entitlements {
  const now = facts.now ?? new Date();
  const extras = facts.extras ?? {};
  const ownProviderActive = Boolean(facts.ownProvider);
  const route = org.billingRoute ?? "rootmail";
  const base = { route, ownProviderActive, extras, rootmailPerDay: null as number | null, rootmailShared: null as number | null };

  // Our own account is not a customer: we count what we send and never stop it.
  // One live workspace is a choice about how we reach customers, not a limit
  // that money lifts, so it stays.
  if (org.isInternal) {
    return {
      ...base,
      standing: "internal",
      paid: false,
      blocks: 0,
      emails: null,
      extraEmails: null,
      emailsPerDay: null,
      people: null,
      marketingEmails: null,
      marketingPerDay: null,
      clients: null,
      members: null,
      workspaces: 1,
      assistantQuestions: null,
      footer: false,
      dailyReason: null,
    };
  }

  let e: Entitlements;
  const graceEnds = graceEndsAt(org.pastDueSince);
  const late = graceEnds !== null && now >= graceEnds;

  if (facts.custom?.active && !late) {
    const c = facts.custom;
    const emails = unlimitedIfMinusOne(c.monthlyQuota);
    e = {
      ...base,
      standing: "custom",
      paid: true,
      blocks: 0,
      emails,
      // The agreed rate per 1,000 is the deal's, so the spending limit only
      // applies when the owner has set one.
      extraEmails: !c.allowOverage
        ? 0
        : org.spendingLimitCents === null || c.overagePer1000Cents <= 0
          ? null
          : Math.floor(org.spendingLimitCents / c.overagePer1000Cents) * 1_000,
      emailsPerDay: null,
      people: unlimitedIfMinusOne(c.people),
      marketingEmails: c.people < 0 ? null : c.people * PAID.marketingEmailsPerPerson,
      marketingPerDay: null,
      clients: unlimitedIfMinusOne(c.includedSubTenants),
      members: unlimitedIfMinusOne(c.seats),
      workspaces: null,
      assistantQuestions: unlimitedIfMinusOne(c.aiCredits),
      footer: false,
      dailyReason: null,
    };
  } else {
    const order = late
      ? { blocks: 0, people: 0 }
      : { blocks: org.transactionalBlocks, people: org.marketingContacts };
    const paid = isPaidOrder(order);
    const limits = limitsForOrder({ ...order, extras: late ? {} : extras });
    // A stolen card can't send a month of spam in one afternoon.
    const isNew =
      paid && (!org.paidSince || now.getTime() - org.paidSince.getTime() < PAID.newAccountDays * DAY_MS);
    const newDaily = order.blocks > 0 && isNew ? order.blocks * PAID.newAccountEmailsPerDayPerBlock : null;
    e = {
      ...base,
      extras: late ? {} : extras,
      standing: late ? "late" : paid ? "paid" : "free",
      paid,
      blocks: order.blocks,
      emails: limits.emails,
      extraEmails: extraEmailsAllowed({ blocks: order.blocks, route }, org.spendingLimitCents),
      emailsPerDay: limits.emailsPerDay ?? newDaily,
      people: limits.people,
      marketingEmails: limits.marketingEmails,
      marketingPerDay: order.people > 0 && isNew ? order.people : null,
      clients: limits.clients,
      members: paid ? Math.max(limits.members, org.limitOverrides?.members ?? 0) : limits.members,
      workspaces: paid ? Math.max(limits.workspaces, org.limitOverrides?.workspaces ?? 0) : limits.workspaces,
      assistantQuestions: limits.assistantQuestions,
      footer: limits.footer,
      dailyReason: limits.emailsPerDay !== null ? "free" : newDaily !== null ? "new_account" : null,
    };
  }

  // A tester gets the product without a till, but not the volume: mail on our
  // own route comes out of an allowance every tester shares.
  if (org.isBeta) {
    e = {
      ...e,
      standing: e.paid ? e.standing : "beta",
      people: null,
      clients: null,
      members: null,
      workspaces: null,
    };
  }

  // Limits that belong to who is delivering, not to the plan. What Rootmail's
  // setup takes today is one number for an account, both kinds of mail together.
  const held = heldOnOurRoute(org);
  if (held) {
    e.rootmailPerDay = env.ROOTMAIL_ROUTE_DAILY_CAP;
    e.rootmailShared = env.ROOTMAIL_ROUTE_SHARED_CAP;
  }
  if (ownProviderActive) {
    // Free's daily pace is there to protect our delivery. Mail their own account
    // delivers goes at that account's pace; the month still counts all of it.
    const freePace = e.dailyReason === "free";
    if (freePace) {
      e.emailsPerDay = null;
      e.dailyReason = null;
    }
    // The half price doesn't buy our delivery either.
    if (!held && (freePace || (e.standing === "paid" && route === "own"))) e.rootmailPerDay = FREE_LIMITS.emailsPerDay;
  }
  if (held && !ownProviderActive) {
    const cap = env.ROOTMAIL_ROUTE_DAILY_CAP;
    if (e.emailsPerDay === null || cap <= e.emailsPerDay) e.dailyReason = held;
    e.emailsPerDay = smaller(e.emailsPerDay, cap);
    e.marketingPerDay = smaller(e.marketingPerDay, cap);
  } else if (e.standing === "paid" && route === "own" && !ownProviderActive) {
    // The half price is for mail their own account delivers. While it is
    // disconnected we deliver it, so mail keeps moving at Free's daily pace.
    e.emailsPerDay = smaller(e.emailsPerDay, FREE_LIMITS.emailsPerDay);
    e.marketingPerDay = smaller(e.marketingPerDay, FREE_LIMITS.emailsPerDay);
    e.dailyReason = "own_disconnected";
  } else if (facts.ownProvider === "smtp") {
    // Plain SMTP tells us nothing about bounces, so it keeps a ceiling.
    if (e.emailsPerDay === null || e.emailsPerDay > BYO_SMTP_DAILY_CAP) e.dailyReason = "own_smtp";
    e.emailsPerDay = smaller(e.emailsPerDay, BYO_SMTP_DAILY_CAP);
    e.marketingPerDay = smaller(e.marketingPerDay, BYO_SMTP_DAILY_CAP);
  }
  return e;
}

// --- Loading the facts ---------------------------------------------------------

/** Extras bought before the price list changed keep working under their new name. */
const RENAMED_EXTRAS: Record<string, ExtraId> = {
  proof_exports: "compliance",
  ai_credit_pack: "assistant_pack",
};

export async function extrasForOrg(organizationId: string): Promise<Partial<Record<ExtraId, number>>> {
  const rows = await db
    .select({ id: orgAddons.addonId, quantity: orgAddons.quantity })
    .from(orgAddons)
    .where(eq(orgAddons.organizationId, organizationId));
  const out: Partial<Record<ExtraId, number>> = {};
  for (const r of rows) {
    const id = RENAMED_EXTRAS[r.id] ?? (r.id as ExtraId);
    if (r.quantity > 0 && (EXTRA_IDS as readonly string[]).includes(id)) out[id] = (out[id] ?? 0) + r.quantity;
  }
  return out;
}

async function customPlanFor(organizationId: string): Promise<CustomPlan | null> {
  const [row] = await db
    .select()
    .from(customPlans)
    .where(and(eq(customPlans.organizationId, organizationId), eq(customPlans.active, true)))
    .limit(1);
  return row ?? null;
}

/** An account's entitlements, read from the database now. */
export async function entitlementsFor(org: EntitledOrg): Promise<Entitlements> {
  if (org.isInternal) return resolveEntitlements(org);
  const [extras, custom, own] = await Promise.all([
    extrasForOrg(org.id),
    customPlanFor(org.id),
    byoStateForOrg(org.id),
  ]);
  const active = own.flagged && own.connection?.status === "active" ? own.connection.provider : null;
  return resolveEntitlements(org, {
    extras,
    custom,
    ownProvider: active as EntitlementFacts["ownProvider"],
  });
}

export async function entitlementsForId(
  organizationId: string,
): Promise<{ org: Organization; entitlements: Entitlements } | null> {
  const [org] = await db.select().from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  return org ? { org, entitlements: await entitlementsFor(org) } : null;
}

// --- Counting what an account uses ----------------------------------------------

/**
 * How many different people an account could send marketing to.
 *
 * One person in three audiences, or with two of the account's clients, is one
 * person. Someone who unsubscribed, bounced, complained or is on the suppression
 * list can't be mailed, so they aren't charged for.
 */
export async function peopleCount(organizationId: string): Promise<number> {
  const audiences = await db
    .select({ id: lists.id, workspaceId: lists.workspaceId, subTenantId: lists.subTenantId, filter: lists.filter })
    .from(lists)
    .innerJoin(workspaces, eq(workspaces.id, lists.workspaceId))
    .where(and(eq(workspaces.organizationId, organizationId), ne(workspaces.environment, "test")));
  if (audiences.length === 0) return 0;

  const reachable = and(
    eq(workspaces.organizationId, organizationId),
    ne(workspaces.environment, "test"),
    eq(contacts.status, "active"),
    sql`not exists (
      select 1 from ${suppressions}
      where ${suppressions.workspaceId} = ${contacts.workspaceId}
        and ${suppressions.email} = ${contacts.email}
        and (${suppressions.subTenantId} is null or ${suppressions.subTenantId} = ${contacts.subTenantId})
    )`,
  );
  const rules = audiences.filter((a) => isSegment(a));
  if (rules.length === 0) {
    const [row] = await db
      .select({ n: sql<number>`count(distinct lower(${contacts.email}))::int` })
      .from(listContacts)
      .innerJoin(lists, eq(lists.id, listContacts.listId))
      .innerJoin(contacts, eq(contacts.id, listContacts.contactId))
      .innerJoin(workspaces, eq(workspaces.id, contacts.workspaceId))
      .where(reachable);
    return row?.n ?? 0;
  }

  // A live-rule audience has no stored members, so its people are found by
  // running the rule, then merged with everyone else by address.
  const stored = await db
    .selectDistinct({ email: sql<string>`lower(${contacts.email})` })
    .from(listContacts)
    .innerJoin(lists, eq(lists.id, listContacts.listId))
    .innerJoin(contacts, eq(contacts.id, listContacts.contactId))
    .innerJoin(workspaces, eq(workspaces.id, contacts.workspaceId))
    .where(reachable);
  const canReach = await db
    .selectDistinct({ id: contacts.id })
    .from(contacts)
    .innerJoin(workspaces, eq(workspaces.id, contacts.workspaceId))
    .where(reachable);
  const ids = new Set(canReach.map((c) => c.id));
  const people = new Set(stored.map((r) => r.email));
  for (const rule of rules) {
    for (const m of await audienceMembers(rule)) if (ids.has(m.id)) people.add(m.email.toLowerCase());
  }
  return people.size;
}

/** Clients that can send: the number the bill and the limit both use. */
export async function activeClientCount(organizationId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(subTenants)
    .innerJoin(workspaces, eq(workspaces.id, subTenants.workspaceId))
    .where(
      and(
        eq(workspaces.organizationId, organizationId),
        ne(workspaces.environment, "test"),
        isNull(subTenants.planPausedAt),
      ),
    );
  return row?.n ?? 0;
}

export async function activeMemberCount(organizationId: string): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(memberships)
    .where(
      and(
        eq(memberships.organizationId, organizationId),
        eq(memberships.active, true),
        isNull(memberships.planPausedAt),
      ),
    );
  return row?.n ?? 0;
}

/** What the account has bought, as the price list wants it. */
export async function orderForOrg(org: EntitledOrg): Promise<PlanOrder> {
  const [clients, extras] = await Promise.all([activeClientCount(org.id), extrasForOrg(org.id)]);
  return {
    blocks: org.transactionalBlocks,
    people: org.marketingContacts,
    clients,
    extras,
    route: org.billingRoute ?? "rootmail",
  };
}
