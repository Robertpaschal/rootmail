import type { SendsThrough } from "@rootmail/core";
import {
  blockedBy,
  entitlementsForId,
  meterFor,
  nextUtcDay,
  nextUtcMonth,
  usageForOrg,
} from "@rootmail/db";

// A campaign checks room for its whole batch up front, but a sequence drips for
// days, so each step is checked again when its turn comes, by the same rules the
// API uses. A step that can't send now is DEFERRED, never dropped: we return
// when to try again, and the drip carries on by itself.

export interface CapacityVerdict {
  ok: boolean;
  /** When to retry (only when !ok): the moment the limit in the way resets. */
  retryAt?: Date;
  /** Plain words for the worker's log. */
  reason?: string;
}

/** Can this account send one more email of `type` right now, through this setup? */
export async function checkSendCapacity(organizationId: string, type: string, through: SendsThrough): Promise<CapacityVerdict> {
  const found = await entitlementsForId(organizationId);
  if (!found) return { ok: true }; // no account to meter against
  const meter = meterFor(type);
  const used = await usageForOrg(organizationId);
  const blocked = blockedBy(found.entitlements, used, meter, 1, through);
  if (!blocked) return { ok: true };
  return blocked !== "month"
    ? { ok: false, retryAt: nextUtcDay(), reason: `${meter} daily limit reached` }
    : { ok: false, retryAt: nextUtcMonth(), reason: `${meter} for the month are used up` };
}
