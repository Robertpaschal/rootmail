import { and, eq } from "drizzle-orm";
import {
  Errors,
  env,
  extraEmailCents,
  EXTRAS,
  type ExtraId,
  formatUsd,
  FREE_LIMITS,
  PAID,
  platformReplyTo,
  purchasesOpen,
  type SendsThrough,
} from "@rootmail/core";
import {
  activeClientCount,
  activeMemberCount,
  type Blocked,
  blockedBy,
  type Entitlements,
  entitlementsFor,
  type Meter,
  meterFor,
  db,
  memberships,
  nextUtcDay,
  nextUtcMonth,
  type Organization,
  peopleCount,
  releaseSends,
  reserveSends,
  roomAt,
  routeToday,
  sharedRouteUsed,
  type Usage,
  usageForOrg,
  users,
  type Workspace,
} from "@rootmail/db";

/**
 * Where a limit turns into an answer.
 *
 * `entitlementsFor` says what an account may do and the meters say what it has
 * done; this file refuses, and says which limit, how much is used, when it
 * resets and where to raise it. A 402 is always something the account can change.
 * A 429 is only ever about speed.
 */

export type LimitName =
  | "emails_per_month"
  | "emails_per_day"
  | "marketing_emails_per_month"
  | "marketing_emails_per_day"
  | "rootmail_setup_shared"
  | "people"
  | "clients"
  | "members"
  | "workspaces"
  | "assistant_questions";

export function dashboardUrl(path: string): string {
  return `${env.DASHBOARD_URL.replace(/\/$/, "")}${path}`;
}

export function limitReached(
  limit: LimitName,
  message: string,
  d: { used: number; allowed: number; resetsAt?: Date | null; raise?: string | null },
) {
  return Errors.quotaExceeded(message, {
    limit,
    used: d.used,
    allowed: d.allowed,
    resets_at: d.resetsAt?.toISOString() ?? null,
    raise_url: d.raise === null ? null : dashboardUrl(d.raise ?? "/billing/change"),
  });
}

const n = (x: number) => x.toLocaleString("en-US");

const CLOSED = "Paid plans aren't open yet.";
/** What buying would change, or the plain fact that it can't be bought yet. */
const offer = (open: string, closed = CLOSED) => (purchasesOpen() ? open : closed);

/** The refusal for a send that has no room, in the words of whichever limit it is. */
export function noRoomToSend(
  org: Pick<Organization, "isBeta">,
  e: Entitlements,
  used: Usage,
  meter: Meter,
  which: Blocked,
  wanted = 1,
) {
  const marketing = meter === "marketing";

  // What Rootmail's setup takes for now. That is our provider's limit, not the
  // product's, and saying so is the difference between a bug report and a quiet
  // goodbye. The way past it is the same every time: a provider of their own.
  if (which === "rootmail_day" || which === "rootmail_shared") {
    const limit: LimitName = marketing ? "marketing_emails_per_day" : "emails_per_day";
    const own = e.ownProviderActive
      ? "Mail from your own provider doesn't have this limit and keeps going."
      : "Connect your own email provider and this limit is gone.";
    const resetsAt = roomAt(which, e, used, wanted);
    if (which === "rootmail_shared") {
      const shared = e.rootmailShared ?? 0;
      const at = `${resetsAt.toISOString().slice(11, 16)} UTC`;
      return limitReached(
        "rootmail_setup_shared",
        `Rootmail's setup takes ${n(shared)} emails in any 24 hours from everyone together for now, and there isn't room for ${wanted > 1 ? `these ${n(wanted)}` : "this one"} yet. Nothing was sent. There's room again at ${at}. ${own}`,
        { used: sharedRouteUsed(used.routeHours), allowed: shared, resetsAt, raise: "/settings/sender" },
      );
    }
    const allowed = e.rootmailPerDay ?? 0;
    const today = routeToday(used);
    const left = Math.max(0, allowed - today);
    return limitReached(
      limit,
      wanted > 1
        ? `This would send ${n(wanted)} emails through Rootmail's setup, and you have ${n(left)} left today, of ${n(allowed)} a day for now. Nothing was sent. ${wanted > allowed ? "It's more than a day allows, so send to fewer people." : "Send to fewer people, or wait for midnight UTC."} ${own}`
        : `That's the ${n(allowed)} emails a day Rootmail's setup takes for now. It resets at midnight UTC. ${own}${e.dailyReason === "open_try" ? " The Sandbox keeps working too." : e.standing === "beta" ? ` If it's in your way, write to ${platformReplyTo()}.` : ""}`,
      { used: today, allowed, resetsAt, raise: "/settings/sender" },
    );
  }

  if (which === "day") {
    const allowed = (marketing ? e.marketingPerDay : e.emailsPerDay) ?? 0;
    const usedToday = marketing ? used.marketingToday : used.emailsToday;
    const limit: LimitName = marketing ? "marketing_emails_per_day" : "emails_per_day";
    const at = { used: usedToday, allowed, resetsAt: nextUtcDay() };
    // A campaign that doesn't fit isn't "your emails for today": they may all still
    // be there, and waiting for midnight won't help one bigger than a whole day.
    if (wanted > 1) {
      const left = Math.max(0, allowed - usedToday);
      const ownAccount = e.dailyReason === "own_disconnected";
      return limitReached(
        limit,
        `This would send ${n(wanted)} emails and you have ${n(left)} left today, of ${n(allowed)} a day. Nothing was sent. ` +
          (wanted > allowed ? "It's more than a day allows, so send to fewer people" : "Send to fewer people, or wait for midnight UTC") +
          (ownAccount ? ", or connect your own email provider, which doesn't have this limit." : "."),
        { ...at, raise: ownAccount ? "/settings/sender" : undefined },
      );
    }
    switch (e.dailyReason) {
      case "own_smtp":
        return limitReached(
          limit,
          `That's the ${n(allowed)} emails a day we send through a plain SMTP connection, because it can't tell us about bounces. It resets at midnight UTC. Amazon SES and Mailgun don't have this limit.`,
          { ...at, raise: "/settings/sender" },
        );
      case "own_disconnected":
        return limitReached(
          limit,
          `Your own email provider is disconnected, so we're sending up to ${n(allowed)} emails a day for you until it's back. It resets at midnight UTC. Reconnect it to remove this limit.`,
          { ...at, raise: "/settings/sender" },
        );
      case "new_account":
        return limitReached(
          limit,
          `That's your ${n(allowed)} emails for today. It resets at midnight UTC. New accounts have a daily safety limit for their first ${PAID.newAccountDays} days. Need more sooner? Write to ${platformReplyTo()}.`,
          { ...at, raise: "/billing/change" },
        );
      default:
        return limitReached(
          limit,
          `Free sends up to ${n(allowed)} emails a day, and you've sent ${n(usedToday)}. It resets at midnight UTC. ${offer(`Paid starts at 5,000 a day for each block, and has no daily limit after ${PAID.newAccountDays} days.`)}`,
          at,
        );
    }
  }

  if (marketing) {
    const allowed = e.marketingEmails ?? 0;
    const left = Math.max(0, allowed - used.marketing);
    return limitReached(
      "marketing_emails_per_month",
      wanted > 1
        ? `This needs ${n(wanted)} marketing emails and you have ${n(left)} left of ${n(allowed)} this month. Nothing was sent. ${offer("Move up in people for more, or wait for the 1st.", `They start again on the 1st. ${CLOSED}`)}`
        : `You've used all ${n(allowed)} marketing emails for this month. ${offer("Move up in people for more, or wait for the 1st.", `They start again on the 1st. ${CLOSED}`)}`,
      { used: used.marketing, allowed, resetsAt: nextUtcMonth() },
    );
  }

  const included = e.emails ?? 0;
  if (e.blocks > 0 || e.standing === "custom") {
    const allowed = included + (e.extraEmails ?? 0);
    const spent = e.blocks > 0 ? ` and ${formatUsd(extraEmailCents(e.extraEmails ?? 0))} of extra emails` : "";
    return limitReached(
      "emails_per_month",
      e.extraEmails === 0
        ? `You've used the ${n(included)} emails in your plan, and extra emails are turned off. Turn them on or add a block to keep sending.`
        : `You've used the ${n(included)} emails in your plan${spent}, which is your spending limit. Raise the limit or add a block to keep sending.`,
      { used: used.emails, allowed, resetsAt: nextUtcMonth(), raise: "/billing#spending-limit" },
    );
  }
  return limitReached(
    "emails_per_month",
    e.standing === "late"
      ? `Your account is on Free limits because a payment is still owed, and you've used the ${n(included)} emails Free includes. Paying brings your plan back at once.`
      : `You've used your ${n(included)} free emails for this month. ${offer("Add a block of 25,000 to keep sending, or wait for the 1st.", `They start again on the 1st. ${CLOSED}`)}`,
    { used: used.emails, allowed: included, resetsAt: nextUtcMonth(), raise: e.standing === "late" ? "/billing" : undefined },
  );
}

// --- Sending ----------------------------------------------------------------------

/** Count one accepted send, or refuse it with the reason. `weight` is more than
 *  one for a message heavy enough to cost more. */
export async function reserveOrRefuse(
  org: Organization,
  e: Entitlements,
  type: string,
  through: SendsThrough,
  weight = 1,
): Promise<void> {
  const meter = meterFor(type);
  const refused = await reserveSends(org.id, e, meter, weight, through);
  if (refused === null) return;
  const used = await usageForOrg(org.id);
  throw noRoomToSend(org, e, used, meter, blockedBy(e, used, meter, weight, through) ?? refused, weight);
}

/** Give the send back when it was never stored. */
export async function releaseSend(org: Pick<Organization, "id">, type: string, through: SendsThrough, weight = 1): Promise<void> {
  await releaseSends(org.id, meterFor(type), weight, through);
}

/** A client left off the plan keeps everything it has, but can't send. */
export function assertClientOnPlan(client: { name: string; planPausedAt: Date | null }): void {
  if (!client.planPausedAt) return;
  throw Errors.quotaExceeded(
    `"${client.name}" isn't one of the clients kept active on this account's plan, so it can't send. Nothing was deleted. Make it active again under Clients${offer(", or move to Paid.", ".")}`,
    { limit: "clients", used: null, allowed: null, resets_at: null, raise_url: dashboardUrl("/sub-tenants") },
  );
}

/** Is there room for `count` more, without counting them? */
export async function assertRoomToSend(org: Organization, type: string, through: SendsThrough, count = 1): Promise<void> {
  if (count <= 0) return;
  const e = await entitlementsFor(org);
  const used = await usageForOrg(org.id);
  const meter = meterFor(type);
  const which = blockedBy(e, used, meter, count, through);
  if (which) throw noRoomToSend(org, e, used, meter, which, count);
}

/**
 * A new campaign waits while the account holds more people than it has.
 *
 * Adding people never fails: a signup that hits a paywall is a person lost, and
 * they are worth more to our customer than to our bill.
 */
export async function assertRoomForPeople(org: Organization): Promise<void> {
  const { people: allowed, standing } = await entitlementsFor(org);
  if (allowed === null) return;
  const used = await peopleCount(org.id);
  if (used <= allowed) return;
  throw limitReached(
    "people",
    `You have ${n(used)} people and ${standing === "free" ? "Free covers" : "your plan covers"} ${n(allowed)}. Everyone is saved. ${offer("Move up in people, or remove some, and this campaign can go out.", `Remove some and this campaign can go out. ${CLOSED}`)}`,
    { used, allowed },
  );
}

/** Is the owner a verified person? Password sign-ups are not until they confirm. */
export async function ownerVerified(organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ verifiedAt: users.emailVerifiedAt })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.organizationId, organizationId), eq(memberships.role, "owner")))
    .limit(1);
  // No owner row at all should never wedge sending.
  return row ? row.verifiedAt != null : true;
}

export async function assertEmailVerified(org: Pick<Organization, "id">): Promise<void> {
  if (!(await ownerVerified(org.id))) {
    throw Errors.forbidden(
      "Verify your email address before sending live email. The link is in your inbox.",
    );
  }
}

/**
 * Marketing mail has to carry the sender's postal address by law, and the worker
 * won't send it without one. Said here, before a campaign or an enrollment is
 * used up finding that out.
 */
export function assertPostalAddress(org: Pick<Organization, "postalAddress">): void {
  if (org.postalAddress?.trim()) return;
  throw Errors.badRequest(
    "Add your postal address first. The law requires one on marketing email, so nothing was sent. Set it under Settings → Sending, or with PATCH /v1/organization { postal_address }.",
    { missing: "postal_address", fix_url: dashboardUrl("/settings/sender") },
  );
}

/**
 * A workspace's own mail, stopped because of its own bounces or complaints.
 * Mail sent as a client is not touched: that client has its own numbers.
 */
export function assertWorkspaceCanSend(workspace: Workspace, subTenantId: string | null): void {
  if (subTenantId || workspace.reputationState !== "paused") return;
  throw Errors.badRequest(
    `Your own sending is paused. ${workspace.reputationReason ?? "Its bounce or complaint rate crossed the limit."} ` +
      `Your clients aren't affected. Start it again at ${env.DASHBOARD_URL.replace(/\/$/, "")}/deliverability ` +
      `(or POST /v1/workspaces/${workspace.id}/resume).`,
  );
}

/** Everything that must be true before a retry or a reply goes out. */
export async function assertCanSend(org: Organization, type: string, through: SendsThrough): Promise<void> {
  // The stop switch outranks everything: a person decided this account must stop.
  if (org.sendingSuspended) {
    throw Errors.forbidden(
      org.sendingSuspendedReason?.trim()
        ? `Sending is suspended for this account: ${org.sendingSuspendedReason}`
        : "Sending is suspended for this account. Contact support to resolve it.",
    );
  }
  await assertEmailVerified(org);
  await assertRoomToSend(org, type, through);
}

// --- Things an account keeps ----------------------------------------------------------

export function clientsFull(e: Entitlements, used: number) {
  const allowed = e.clients ?? 0;
  return limitReached(
    "clients",
    e.paid
      ? `You have ${n(used)} active clients, the most a plan can hold without talking to us. Write to ${platformReplyTo()} and we'll agree a price for more.`
      : `${e.standing === "late" ? "Your account is on Free limits, which cover" : "Free includes"} ${allowed} clients and you have ${n(used)}. ${offer(`Paid includes ${PAID.clientsIncluded}, then $1 each up to $40 a month.`)}`,
    { used, allowed, raise: e.paid ? null : "/billing/change" },
  );
}

/** Room for one more client that can send. */
export async function assertRoomForClient(org: Organization): Promise<void> {
  const e = await entitlementsFor(org);
  if (e.clients === null) return;
  const used = await activeClientCount(org.id);
  if (used >= e.clients) throw clientsFull(e, used);
}

export function membersFull(e: Entitlements, used: number) {
  const allowed = e.members ?? 0;
  return limitReached(
    "members",
    e.paid
      ? `Your team is at ${n(allowed)} people, counting open invitations. Write to ${platformReplyTo()} and we'll raise it at no charge.`
      : `Free is for ${FREE_LIMITS.members} people, counting open invitations. ${offer("Paid takes as many as you need, at no extra charge.")}`,
    { used, allowed, raise: e.paid ? null : "/billing/change" },
  );
}

export function workspacesFull(e: Entitlements, used: number) {
  const allowed = e.workspaces ?? 0;
  return limitReached(
    "workspaces",
    e.paid
      ? `You have ${n(allowed)} workspaces. Write to ${platformReplyTo()} and we'll raise it at no charge.`
      : `Free has ${allowed} live workspace, plus the Sandbox. ${offer("Paid takes as many as you need, at no extra charge.")}`,
    { used, allowed, raise: e.paid ? null : "/billing/change" },
  );
}

/** The refusal for one of the few things that are bought on their own. */
export function extraNeeded(id: ExtraId) {
  const x = EXTRAS[id];
  return Errors.featureLocked(id, {
    message: `${x.name} is an extra, at ${formatUsd(x.cents)} a month.${offer("", " It isn't on sale yet.")}`,
    name: x.name,
    price_cents: x.cents,
    upgrade_url: dashboardUrl(`/billing/change?extra=${id}`),
    docs_url: `https://${env.ROOTMAIL_DOMAIN}/pricing`,
  });
}

// --- Assistant --------------------------------------------------------------------------

export function questionsUsedUp(e: Entitlements, used: number) {
  return limitReached(
    "assistant_questions",
    `You've asked the assistant ${n(used)} questions this month, which is all your plan has. ${offer("Add 100 more, or wait for the 1st.", "They start again on the 1st.")}`,
    { used, allowed: e.assistantQuestions ?? 0, resetsAt: nextUtcMonth(), raise: "/billing/change?extra=assistant_pack" },
  );
}

// --- The whole picture, for the billing screens ------------------------------------------

export interface UsageState {
  entitlements: Entitlements;
  usage: Usage;
  people: number;
  clients: number;
  members: number;
  /** Emails past the plan so far this month, and what they will cost. */
  extraEmails: number;
  extraCents: number;
}

export async function usageState(org: Organization): Promise<UsageState> {
  const [entitlements, usage, people, clients, members] = await Promise.all([
    entitlementsFor(org),
    usageForOrg(org.id),
    peopleCount(org.id),
    activeClientCount(org.id),
    activeMemberCount(org.id),
  ]);
  const extraEmails =
    entitlements.blocks > 0 && entitlements.emails !== null ? Math.max(0, usage.emails - entitlements.emails) : 0;
  return { entitlements, usage, people, clients, members, extraEmails, extraCents: extraEmailCents(extraEmails) };
}

