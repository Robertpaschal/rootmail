import type { Redis } from "ioredis";
import { eq } from "drizzle-orm";
import { createRedis, limitWarningEmail, sendSystemEmail, winBackJob } from "@rootmail/core";
import { admitWaitlisted, contactEvents, currentPeriod, db, memberships, organizations, syncAllCustomersToAudience, users, workspaces } from "@rootmail/db";
import { billingProvider, dailyBilling } from "@rootmail/billing";
import { limitWarnings } from "./limit-warnings";

// Conditional lifecycle email, sent by a daily sweep and de-duplicated in Redis so
// nothing re-sends. Bodies are inline + email-client-safe, matching the platform
// email style. Only the verified account owner is contacted, batches are capped, and
// the (marketing-ish) win-back respects the announcement opt-out.

const DAY_SEC = 86_400;
const DORMANT_DAYS = 21;
const MAX_PER_SWEEP = 500; // safety cap on outbound per run

/** Redis SET NX EX — true the first time a key is set (i.e. not yet sent in-window). */
async function claim(redis: Redis, key: string, ttlSec: number): Promise<boolean> {
  return (await redis.set(key, "1", "EX", ttlSec, "NX")) === "OK";
}

interface Owner {
  orgId: string;
  name: string | null;
  email: string;
  verified: boolean;
  optedOut: boolean;
  lastActiveAt: Date | null;
}

/** The account owner for each org (one row per org). */
async function ownersByOrg(): Promise<Owner[]> {
  const rows = await db
    .select({
      orgId: memberships.organizationId,
      name: users.name,
      email: users.email,
      verifiedAt: users.emailVerifiedAt,
      optOutAt: users.announcementOptOutAt,
      lastActiveAt: users.lastActiveAt,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.role, "owner"));
  return rows.map((r) => ({
    orgId: r.orgId,
    name: r.name,
    email: r.email,
    verified: r.verifiedAt != null,
    optedOut: r.optOutAt != null,
    lastActiveAt: r.lastActiveAt,
  }));
}

/** Add the last people still waiting from when an account's size could turn them away. */
async function admitWaitlistedSweep(): Promise<void> {
  const rows = await db
    .selectDistinct({ orgId: workspaces.organizationId })
    .from(contactEvents)
    .innerJoin(workspaces, eq(workspaces.id, contactEvents.workspaceId))
    .where(eq(contactEvents.kind, "waitlisted"));

  for (const { orgId } of rows) {
    try {
      const admitted = await admitWaitlisted(orgId);
      if (admitted > 0) console.log(`[lifecycle] admitted ${admitted} waiting signup(s) for ${orgId}`);
    } catch (err) {
      console.warn(`[lifecycle] admitting waiting signups failed for ${orgId}: ${String(err)}`);
    }
  }
}

// winBackJob moved to @rootmail/core (lifecycle-email.ts) so the staff preview
// can build the exact same job; re-exported here for existing importers.
export { winBackJob };

export async function processLifecycleSweep(): Promise<void> {
  const redis = createRedis() as unknown as Redis;
  let sent = 0;
  try {
    await admitWaitlistedSweep().catch((err) => console.warn(`[lifecycle] waitlist sweep failed: ${String(err)}`));

    // Money first, so a limit below is judged on today's plan. Each part logs its
    // own failure and the rest of the sweep carries on.
    await dailyBilling(billingProvider(), (m) => console.warn(m))
      .then((r) => {
        if (r.extraEmailsBilled + r.clientsChanged + r.movedToFree > 0) {
          console.log(`[lifecycle] billing: ${r.extraEmailsBilled} extra-email charges, ${r.clientsChanged} client counts changed, ${r.movedToFree} moved to Free limits`);
        }
      })
      .catch((err) => console.warn(`[lifecycle] billing failed: ${String(err)}`));

    // Keep OUR audience honest. Signup, onboarding and plan changes each push a
    // refresh already, but a fire-and-forget push can be lost (a restart mid
    // request, a webhook we never saw) and a stale trait is worse than a
    // missing one: it silently puts people in — or leaves them out of — a
    // segment. This is the repair, and it is why those hooks can be lossy.
    await syncAllCustomersToAudience()
      .then((r) => console.log(`[lifecycle] audience sync: ${r.synced} customers, ${r.skipped} skipped`))
      .catch((err) => console.warn(`[lifecycle] audience sync failed: ${String(err)}`));
    const owners = await ownersByOrg();
    const ownerByOrg = new Map(owners.map((o) => [o.orgId, o]));

    // --- Close to a limit: 80% and 100% of what THIS account has ---
    const month = currentPeriod();
    for (const org of await db.select().from(organizations)) {
      if (sent >= MAX_PER_SWEEP) break;
      const owner = ownerByOrg.get(org.id);
      if (!owner?.verified || org.isInternal) continue;
      try {
        for (const w of await limitWarnings(org)) {
          // Once for each meter and mark in a month.
          if (!(await claim(redis, `lc:limit:${org.id}:${month}:${w.meter}:${w.mark}`, 40 * DAY_SEC))) continue;
          const mail = limitWarningEmail(owner.name, w);
          // transactional: "you are near your limit" is account operations, not a pitch.
          await sendSystemEmail({ to: owner.email, subject: mail.subject, html: mail.html, text: mail.text, cls: "transactional" });
          sent++;
        }
      } catch (err) {
        console.warn(`[lifecycle] limit check failed for ${org.id}: ${String(err)}`);
      }
    }

    // --- Inactivity win-back: dormant owners (marketing-ish → respects opt-out) ---
    const cutoff = new Date(Date.now() - DORMANT_DAYS * DAY_SEC * 1000);
    for (const owner of owners) {
      if (sent >= MAX_PER_SWEEP) break;
      if (!owner.verified || owner.optedOut) continue;
      // Never stamped (legacy/inactive) is treated as "not yet known" — skip until we
      // have a real activity signal, so we don't blast everyone on first rollout.
      if (!owner.lastActiveAt || owner.lastActiveAt >= cutoff) continue;
      if (!(await claim(redis, `lc:winback:${owner.orgId}`, 45 * DAY_SEC))) continue; // once/spell
      await sendSystemEmail(winBackJob(owner));
      sent++;
    }

    if (sent > 0) console.log(`[lifecycle] sent ${sent} lifecycle email(s)`);
  } finally {
    await redis.quit().catch(() => {});
  }
}
