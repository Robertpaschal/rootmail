import { dayRoom } from "./our-setup";
import type { Billing } from "./types";

/**
 * What a practice send costs today. It's a real send, so it comes out of the
 * same daily number as everything else. Null where there is no daily number.
 */
export function runsLeft(billing: Pick<Billing, "limits" | "usage"> | null, sandbox: boolean): { text: string; none: boolean } | null {
  if (sandbox) return { text: "Runs from the sandbox are free, up to 50 a day.", none: false };
  const room = billing && dayRoom(billing);
  if (!room) return null;
  const { limit } = room;
  const left = Math.max(0, limit - room.used);
  if (left === 0) return { text: `Each run is a real email, and you've sent all ${limit} for today. More at midnight UTC, or run them from the sandbox.`, none: true };
  return { text: `Each run is a real email, so it uses one of your ${limit} for today. ${left} left.`, none: false };
}
