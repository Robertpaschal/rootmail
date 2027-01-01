import type { SendingAccess } from "./types";

/** What Rootmail's own setup takes today, or null where it has no limit of its own. */
export type OurSetup = { perDay: number | null; confirmed: boolean };

export function ourSetup(access: SendingAccess | null): OurSetup {
  return { perDay: access?.rootmail_daily_limit ?? null, confirmed: access?.rootmail_required ?? false };
}

/** One sentence, or null when there is nothing to warn about. */
export function ourSetupLimit({ perDay, confirmed }: OurSetup): string | null {
  const to = confirmed ? "to inboxes you've confirmed" : null;
  if (perDay === null) return to ? `For now it only sends ${to}.` : null;
  return `For now it sends up to ${perDay} ${perDay === 1 ? "email" : "emails"} a day${to ? `, ${to}` : ""}.`;
}
