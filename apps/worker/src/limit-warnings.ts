import { BILLING_RULES, type LimitWarning } from "@rootmail/core";
import {
  type Entitlements,
  entitlementsFor,
  type Organization,
  peopleCount,
  type Usage,
  usageForOrg,
} from "@rootmail/db";

/** The highest mark reached, or null below the first one. */
export function markReached(used: number, allowed: number | null): number | null {
  if (allowed === null || allowed <= 0) return null;
  const percent = (used / allowed) * 100;
  return [...BILLING_RULES.warnAtPercent].reverse().find((m) => percent >= m) ?? null;
}

/** Which limits an account is near or at, from what it really has. */
export function warningsFor(e: Entitlements, usage: Usage, people: number): LimitWarning[] {
  const paid = e.paid;
  const canPassEmails = e.extraEmails === null || e.extraEmails > 0;
  const meters: { meter: LimitWarning["meter"]; used: number; allowed: number | null }[] = [
    { meter: "emails", used: usage.emails, allowed: e.emails },
    { meter: "marketing", used: usage.marketing, allowed: e.marketingEmails },
    { meter: "people", used: people, allowed: e.people },
  ];
  // Past the plan, the wall that stops mail is the spending limit.
  if (e.emails !== null && e.extraEmails !== null && e.extraEmails > 0) {
    meters.push({ meter: "spending", used: Math.max(0, usage.emails - e.emails), allowed: e.extraEmails });
  }
  return meters.flatMap(({ meter, used, allowed }) => {
    const mark = markReached(used, allowed);
    return mark === null ? [] : [{ meter, mark, used, allowed: allowed!, paid, canPassEmails }];
  });
}

export async function limitWarnings(org: Organization): Promise<LimitWarning[]> {
  const e = await entitlementsFor(org);
  const usage = await usageForOrg(org.id);
  // Counting people reads every audience, so only when there is a size to pass.
  const people = e.people === null ? 0 : await peopleCount(org.id);
  return warningsFor(e, usage, people);
}
