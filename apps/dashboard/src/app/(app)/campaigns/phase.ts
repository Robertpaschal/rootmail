// Plain module — deliberately NOT "use client".
//
// These live apart from launch.tsx because a server component needs to CALL
// phaseFor(), and Next only lets components cross the client boundary,
// never arbitrary functions. Keeping the type and the mapping here means both
// sides can use them; launch.tsx imports the type back for its props.

import type { Campaign } from "@/lib/types";

export const CAMPAIGN_JOURNEY = ["Build", "Review", "Sending", "Delivered", "Engagement"] as const;
export type CampaignPhase = (typeof CAMPAIGN_JOURNEY)[number];

/**
 * Nothing has left yet, so it can still be changed, timed or sent. A cancelled
 * campaign is only here if it was stopped before it started; `sent_at` marks one
 * that was stopped part-way, and that one is over.
 */
export function notYetSent(c: Pick<Campaign, "status" | "sent_at">): boolean {
  return c.status === "draft" || c.status === "scheduled" || (c.status === "cancelled" && !c.sent_at);
}

/** Where a saved campaign sits on the rail. */
export function phaseFor(c: Pick<Campaign, "status" | "sent_at">): CampaignPhase {
  if (notYetSent(c)) return "Review";
  if (c.status === "sending") return "Sending";
  return "Delivered";
}

export const CAMPAIGN_STATUS: Record<Campaign["status"], { label: string; badge: "secondary" | "warning" | "success" | "muted" }> = {
  draft: { label: "Draft", badge: "secondary" },
  scheduled: { label: "Scheduled", badge: "warning" },
  sending: { label: "Sending", badge: "warning" },
  sent: { label: "Sent", badge: "success" },
  cancelled: { label: "Stopped", badge: "muted" },
};
