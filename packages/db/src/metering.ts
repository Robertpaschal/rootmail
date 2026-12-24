import { and, eq, sql } from "drizzle-orm";
import { newId } from "@rootmail/core";
import { db } from "./client";
import { type Entitlements } from "./entitlements";
import { marketingDailyUsage, transactionalDailyUsage, usageRecords } from "./schema";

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
  questions: number;
}

export async function usageForOrg(organizationId: string, now = new Date()): Promise<Usage> {
  const [[month], [tx], [mk]] = await Promise.all([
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
      .select({ n: transactionalDailyUsage.sent })
      .from(transactionalDailyUsage)
      .where(and(eq(transactionalDailyUsage.organizationId, organizationId), eq(transactionalDailyUsage.day, currentDay(now))))
      .limit(1),
    db
      .select({ n: marketingDailyUsage.sent })
      .from(marketingDailyUsage)
      .where(and(eq(marketingDailyUsage.organizationId, organizationId), eq(marketingDailyUsage.day, currentDay(now))))
      .limit(1),
  ]);
  return {
    emails: month?.emails ?? 0,
    emailsToday: tx?.n ?? 0,
    marketing: month?.marketing ?? 0,
    marketingToday: mk?.n ?? 0,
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

/** Which ceiling `n` more would pass, month first. Null = there is room. */
export function blockedBy(e: Entitlements, used: Usage, meter: Meter, n = 1): "month" | "day" | null {
  const { month, day } = ceilings(e, meter);
  const [usedMonth, usedDay] =
    meter === "marketing" ? [used.marketing, used.marketingToday] : [used.emails, used.emailsToday];
  if (month !== null && usedMonth + n > month) return "month";
  if (day !== null && usedDay + n > day) return "day";
  return null;
}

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

async function bumpDay(organizationId: string, meter: Meter, n: number, cap: number | null): Promise<boolean> {
  const table = meter === "marketing" ? marketingDailyUsage : transactionalDailyUsage;
  const day = currentDay();
  await db
    .insert(table)
    .values({ id: newId("usage"), organizationId, day, sent: 0 })
    .onConflictDoNothing({ target: [table.organizationId, table.day] });
  const rows = await db
    .update(table)
    .set({ sent: sql`greatest(0, ${table.sent} + ${n})`, updatedAt: new Date() })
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

/**
 * Reserve `n` sends, or say which ceiling is in the way. Nothing is counted
 * when it refuses.
 */
export async function reserveSends(
  organizationId: string,
  e: Entitlements,
  meter: Meter,
  n = 1,
): Promise<"month" | "day" | null> {
  const { month, day } = ceilings(e, meter);
  if (!(await bumpMonth(organizationId, meter, n, month))) return "month";
  if (!(await bumpDay(organizationId, meter, n, day))) {
    await bumpMonth(organizationId, meter, -n, null);
    return "day";
  }
  return null;
}

/** Count sends whose room was checked earlier, as a batch. */
export async function recordSends(organizationId: string, meter: Meter, n = 1): Promise<void> {
  await bumpMonth(organizationId, meter, n, null);
  await bumpDay(organizationId, meter, n, null);
}

/** Give a reservation back when the send never happened. */
export async function releaseSends(organizationId: string, meter: Meter, n = 1): Promise<void> {
  await recordSends(organizationId, meter, -n);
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
