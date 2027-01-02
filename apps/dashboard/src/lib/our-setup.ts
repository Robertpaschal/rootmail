import type { Billing, SendingAccess } from "./types";

/** What Rootmail's own setup takes today, or null where it has no limit of its own. */
export type OurSetup = { perDay: number | null; confirmed: boolean };

export function ourSetup(access: SendingAccess | null): OurSetup {
  return { perDay: access?.rootmail_daily_limit ?? null, confirmed: access?.rootmail_required ?? false };
}

/** One sentence, or null when there is nothing to warn about. `who` names the setup where "it" could mean the plan. */
export function ourSetupLimit({ perDay, confirmed }: OurSetup, who = "it"): string | null {
  const to = confirmed ? "to inboxes you've confirmed" : null;
  if (perDay === null) return to ? `For now ${who} only sends ${to}.` : null;
  return `For now ${who} sends up to ${perDay} ${perDay === 1 ? "email" : "emails"} a day${to ? `, ${to}` : ""}.`;
}

type Room = { used: number; limit: number };

/** Today's room through Rootmail's setup, both kinds of mail together. Null where nothing holds it. */
export function ourSetupToday({ limits, usage }: Pick<Billing, "limits" | "usage">): Room | null {
  return limits.rootmail_per_day === null ? null : { used: usage.rootmail_today, limit: limits.rootmail_per_day };
}

/**
 * The daily number that stops this account's next email of a kind. Through
 * Rootmail's setup both kinds share one; anywhere else each has its own, if any.
 */
export function dayRoom(billing: Pick<Billing, "limits" | "usage">, kind: "emails" | "marketing" = "emails"): (Room & { shared: boolean }) | null {
  const { limits, usage } = billing;
  const ours = ourSetupToday(billing);
  if (ours && (limits.daily_reason === "beta" || limits.daily_reason === "open_try")) return { ...ours, shared: true };
  const limit = kind === "marketing" ? limits.marketing_emails_per_day : limits.emails_per_day;
  return limit === null ? null : { used: kind === "marketing" ? usage.marketing_emails_today : usage.emails_today, limit, shared: false };
}
