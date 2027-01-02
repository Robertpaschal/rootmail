import { and, eq, gte, sql } from "drizzle-orm";
import { newId, openTryEnabled, ownRouteSandboxed, type SendsThrough } from "@rootmail/core";
import { db } from "./client";
import { type Entitlements } from "./entitlements";
import { marketingDailyUsage, organizations, rootmailRouteHours, transactionalDailyUsage, usageRecords } from "./schema";

/**
 * The meters. Product mail and marketing mail are counted apart, each by month
 * and by day, and never mix.
 *
 * A send is RESERVED before it is accepted: the check and the count are one
 * conditional UPDATE, so sends arriving together can't slip past a limit.
 */
export type Meter = "emails" | "marketing";

/** Which meter a message type feeds. */
export function meterFor(type: string): Meter {
  return type === "marketing" || type === "sales" ? "marketing" : "emails";
}

/** Calendar month in UTC, "2026-06". */
export function currentPeriod(d = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
/** Day in UTC, "2026-06-03". */
export function currentDay(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
/** Just after a daily limit resets. */
export function nextUtcDay(t = new Date()): Date {
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + 1, 0, 5, 0));
}
/** Just after the monthly amounts reset. */
export function nextUtcMonth(t = new Date()): Date {
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1, 0, 5, 0));
}

export interface Usage {
  emails: number;
  emailsToday: number;
  marketing: number;
  marketingToday: number;
  /** Of today's mail, what left through Rootmail's setup. */
  emailsRootmailToday: number;
  marketingRootmailToday: number;
  /** What everyone held on Rootmail's setup sent through it lately, by hour. */
  routeHours: RouteHour[];
  questions: number;
}

export type RouteHour = { hour: Date; sent: number };

const HOUR_MS = 3_600_000;
const hourOf = (t: Date) => new Date(Math.floor(t.getTime() / HOUR_MS) * HOUR_MS);
/** The oldest hour that can still hold mail from the last 24. */
const windowStart = (now: Date) => new Date(hourOf(now).getTime() - 24 * HOUR_MS);

async function routeHours(now: Date, on: Executor = db): Promise<RouteHour[]> {
  return on.select().from(rootmailRouteHours).where(gte(rootmailRouteHours.hour, windowStart(now))).orderBy(rootmailRouteHours.hour);
}

/** What everyone together sent through Rootmail's setup in the last 24 hours. */
export function sharedRouteUsed(hours: RouteHour[]): number {
  return Math.max(0, hours.reduce((n, h) => n + h.sent, 0));
}

/** When `n` more fit under the limit everyone shares, as the oldest hours pass out of the 24. */
export function sharedRoomAt(hours: RouteHour[], n: number, cap: number, now = new Date()): Date {
  let used = sharedRouteUsed(hours);
  for (const h of hours) {
    if (used + n <= cap) break;
    used -= h.sent;
    if (used + n <= cap) return new Date(h.hour.getTime() + 25 * HOUR_MS);
  }
  return used + n <= cap ? now : new Date(now.getTime() + 24 * HOUR_MS);
}

export async function usageForOrg(organizationId: string, now = new Date()): Promise<Usage> {
  const [[month], [tx], [mk], hours] = await Promise.all([
    db
      .select({
        emails: usageRecords.emailsSent,
        marketing: usageRecords.marketingSent,
        questions: usageRecords.aiCreditsUsed,
      })
      .from(usageRecords)
      .where(and(eq(usageRecords.organizationId, organizationId), eq(usageRecords.period, currentPeriod(now))))
      .limit(1),
    db
      .select({ n: transactionalDailyUsage.sent, ours: transactionalDailyUsage.sentRootmail })
      .from(transactionalDailyUsage)
      .where(and(eq(transactionalDailyUsage.organizationId, organizationId), eq(transactionalDailyUsage.day, currentDay(now))))
      .limit(1),
    db
      .select({ n: marketingDailyUsage.sent, ours: marketingDailyUsage.sentRootmail })
      .from(marketingDailyUsage)
      .where(and(eq(marketingDailyUsage.organizationId, organizationId), eq(marketingDailyUsage.day, currentDay(now))))
      .limit(1),
    routeHours(now),
  ]);
  return {
    emails: month?.emails ?? 0,
    emailsToday: tx?.n ?? 0,
    marketing: month?.marketing ?? 0,
    marketingToday: mk?.n ?? 0,
    emailsRootmailToday: tx?.ours ?? 0,
    marketingRootmailToday: mk?.ours ?? 0,
    routeHours: hours,
    questions: month?.questions ?? 0,
  };
}

/** A meter's two ceilings. For product mail the month includes extra emails. */
export function ceilings(e: Entitlements, meter: Meter): { month: number | null; day: number | null } {
  if (meter === "marketing") return { month: e.marketingEmails, day: e.marketingPerDay };
  return {
    month: e.emails === null || e.extraEmails === null ? null : e.emails + e.extraEmails,
    day: e.emailsPerDay,
  };
}

/**
 * What can stand in the way of a send: the month, the day, the account's own
 * number on Rootmail's setup, or the one everyone on it shares.
 */
export type Blocked = "month" | "day" | "rootmail_day" | "rootmail_shared";

/** What an account sent today through Rootmail's setup, both kinds together. */
export const routeToday = (used: Usage) => used.emailsRootmailToday + used.marketingRootmailToday;

/** What `n` more would pass on Rootmail's setup alone. */
function routeFull(e: Entitlements, today: number, shared: number, n: number): "rootmail_day" | "rootmail_shared" | null {
  if (e.rootmailPerDay !== null && today + n > e.rootmailPerDay) return "rootmail_day";
  if (e.rootmailShared !== null && shared + n > e.rootmailShared) return "rootmail_shared";
  return null;
}

/** When a send that was stopped can go. */
export function roomAt(which: Blocked, e: Entitlements, used: Usage, n = 1, now = new Date()): Date {
  if (which === "month") return nextUtcMonth(now);
  if (which === "rootmail_shared") return sharedRoomAt(used.routeHours, n, e.rootmailShared ?? 0, now);
  return nextUtcDay(now);
}

/**
 * Which ceiling `n` more would pass, month first. Null = there is room.
 * `through` is the setup they leave by (`sendsThrough`).
 */
export function blockedBy(e: Entitlements, used: Usage, meter: Meter, n: number, through: SendsThrough): Blocked | null {
  const { month, day } = ceilings(e, meter);
  const [usedMonth, usedDay] =
    meter === "marketing" ? [used.marketing, used.marketingToday] : [used.emails, used.emailsToday];
  if (month !== null && usedMonth + n > month) return "month";
  const full = through === "rootmail" ? routeFull(e, routeToday(used), sharedRouteUsed(used.routeHours), n) : null;
  if (full) return full;
  return day !== null && usedDay + n > day ? "day" : null;
}

type Executor = Pick<typeof db, "select" | "insert" | "update" | "execute">;

const monthColumn = { emails: usageRecords.emailsSent, marketing: usageRecords.marketingSent } as const;

async function bumpMonth(organizationId: string, meter: Meter, n: number, cap: number | null): Promise<boolean> {
  const col = monthColumn[meter];
  const period = currentPeriod();
  await db
    .insert(usageRecords)
    .values({ id: newId("usage"), organizationId, period })
    .onConflictDoNothing({ target: [usageRecords.organizationId, usageRecords.period] });
  const rows = await db
    .update(usageRecords)
    .set({
      ...(meter === "marketing"
        ? { marketingSent: sql`greatest(0, ${col} + ${n})` }
        : { emailsSent: sql`greatest(0, ${col} + ${n})` }),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(usageRecords.organizationId, organizationId),
        eq(usageRecords.period, period),
        cap === null ? undefined : sql`${col} + ${n} <= ${cap}`,
      ),
    )
    .returning({ id: usageRecords.id });
  return rows.length > 0;
}

/** Count `n` today. Mail through Rootmail's setup counts twice: in the day, and in its own share of it. */
async function bumpDay(
  organizationId: string,
  meter: Meter,
  n: number,
  through: SendsThrough,
  cap: number | null,
  on: Executor = db,
): Promise<boolean> {
  const ours = through === "rootmail";
  const table = meter === "marketing" ? marketingDailyUsage : transactionalDailyUsage;
  const day = currentDay();
  await on
    .insert(table)
    .values({ id: newId("usage"), organizationId, day, sent: 0 })
    .onConflictDoNothing({ target: [table.organizationId, table.day] });
  const rows = await on
    .update(table)
    .set({
      sent: sql`greatest(0, ${table.sent} + ${n})`,
      ...(ours ? { sentRootmail: sql`greatest(0, ${table.sentRootmail} + ${n})` } : {}),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(table.organizationId, organizationId),
        eq(table.day, day),
        cap === null ? undefined : sql`${table.sent} + ${n} <= ${cap}`,
      ),
    )
    .returning({ id: table.id });
  return rows.length > 0;
}

/** Count `n` in the hour everyone on Rootmail's setup shares, when this account is held to it (`heldOnOurRoute`). */
async function bumpRouteHour(organizationId: string, n: number, on: Executor = db): Promise<void> {
  const everyone = openTryEnabled() && ownRouteSandboxed();
  await on.execute(sql`
    insert into ${rootmailRouteHours} (hour, sent)
    select date_trunc('hour', now()), ${n}::int from ${organizations}
    where ${organizations.id} = ${organizationId} and not ${organizations.isInternal}
      and (${organizations.isBeta} or ${everyone}::boolean)
    on conflict (hour) do update set sent = ${rootmailRouteHours.sent} + excluded.sent
  `);
}

/**
 * The same, for an account held on Rootmail's setup. Its number covers both
 * kinds of mail and everyone shares another, so the check spans three tables:
 * one at a time, under a lock. That is at most a few hundred sends a day.
 */
async function bumpHeld(organizationId: string, e: Entitlements, meter: Meter, n: number, day: number | null): Promise<Blocked | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('rootmail:our-route'))`);
    const mine = (table: typeof transactionalDailyUsage | typeof marketingDailyUsage) =>
      tx.select({ n: table.sentRootmail }).from(table).where(and(eq(table.organizationId, organizationId), eq(table.day, currentDay()))).limit(1);
    const today = [(await mine(transactionalDailyUsage))[0], (await mine(marketingDailyUsage))[0]].reduce((t, r) => t + (r?.n ?? 0), 0);
    const full = routeFull(e, today, e.rootmailShared === null ? 0 : sharedRouteUsed(await routeHours(new Date(), tx)), n);
    if (full) return full;
    if (!(await bumpDay(organizationId, meter, n, "rootmail", day, tx))) return "day";
    await bumpRouteHour(organizationId, n, tx);
    return null;
  });
}

/**
 * Reserve `n` sends, or say which ceiling is in the way. Nothing is counted
 * when it refuses.
 */
export async function reserveSends(
  organizationId: string,
  e: Entitlements,
  meter: Meter,
  n: number,
  through: SendsThrough,
): Promise<Blocked | null> {
  const { month, day } = ceilings(e, meter);
  if (!(await bumpMonth(organizationId, meter, n, month))) return "month";
  const full =
    through === "rootmail" && e.rootmailPerDay !== null
      ? await bumpHeld(organizationId, e, meter, n, day)
      : (await bumpDay(organizationId, meter, n, through, day)) ? null : "day";
  if (full) await bumpMonth(organizationId, meter, -n, null);
  return full;
}

/** Count sends whose room was checked earlier, as a batch. */
export async function recordSends(organizationId: string, meter: Meter, n: number, through: SendsThrough): Promise<void> {
  await bumpMonth(organizationId, meter, n, null);
  await bumpDay(organizationId, meter, n, through, null);
  if (through === "rootmail") await bumpRouteHour(organizationId, n);
}

/** Give a reservation back when the send never happened. */
export async function releaseSends(organizationId: string, meter: Meter, n: number, through: SendsThrough): Promise<void> {
  await recordSends(organizationId, meter, -n, through);
}

/** Reserve one assistant question. Returns false at the limit. */
export async function reserveQuestion(organizationId: string, allowance: number | null): Promise<boolean> {
  const period = currentPeriod();
  await db
    .insert(usageRecords)
    .values({ id: newId("usage"), organizationId, period })
    .onConflictDoNothing({ target: [usageRecords.organizationId, usageRecords.period] });
  const rows = await db
    .update(usageRecords)
    .set({ aiCreditsUsed: sql`${usageRecords.aiCreditsUsed} + 1`, updatedAt: new Date() })
    .where(
      and(
        eq(usageRecords.organizationId, organizationId),
        eq(usageRecords.period, period),
        allowance === null ? undefined : sql`${usageRecords.aiCreditsUsed} + 1 <= ${allowance}`,
      ),
    )
    .returning({ id: usageRecords.id });
  return rows.length > 0;
}

/** Give a question back when the assistant never answered it. */
export async function releaseQuestion(organizationId: string): Promise<void> {
  await db
    .update(usageRecords)
    .set({ aiCreditsUsed: sql`greatest(0, ${usageRecords.aiCreditsUsed} - 1)`, updatedAt: new Date() })
    .where(and(eq(usageRecords.organizationId, organizationId), eq(usageRecords.period, currentPeriod())));
}
