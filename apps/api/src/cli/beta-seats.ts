/**
 * beta-seats — print who is holding the automatic beta seats, run on the host.
 *
 *   pnpm --filter @rootmail/api exec tsx src/cli/beta-seats.ts
 *
 * Read-only. Prints the public count (as /v1/beta/status shows it) and one line
 * per automatic code with the reason it does or does not hold a seat. Addresses
 * are reduced to their domain, so the output is safe to keep in a release log.
 */
import { pathToFileURL } from "node:url";
import { and, count, eq, inArray } from "drizzle-orm";
import { closeDb, db, memberships, messages, organizations, users, workspaces } from "@rootmail/db";
import { autoAdmitRemaining, autoSeatRoster } from "../lib/beta-waitlist";

export async function main(out: (line: string) => void = console.log): Promise<void> {
  const seats = await autoAdmitRemaining();
  out(`Beta seats: ${seats.left} of ${seats.limit} left (${seats.used} held)`);
  const roster = await autoSeatRoster();
  const byReason = new Map<string, number>();
  for (const r of roster) byReason.set(r.reason, (byReason.get(r.reason) ?? 0) + 1);
  for (const [reason, n] of [...byReason].sort()) out(`  ${reason}: ${n}`);
  for (const r of roster) out(`  ${r.id} ${r.createdAt.toISOString().slice(0, 10)} @${r.domain} ${r.reason}`);

  // For a seat a tester holds, enough to recognise the account without
  // printing it: when it was made, a masked owner address, and whether it
  // has ever sent anything.
  const held = roster.filter((r) => r.reason === "held_by_tester").map((r) => r.id);
  if (held.length === 0) return;
  const orgs = await db
    .select({ id: organizations.id, invite: organizations.betaInviteId, createdAt: organizations.createdAt })
    .from(organizations)
    .where(inArray(organizations.betaInviteId, held));
  for (const o of orgs) {
    const owners = await db
      .select({ email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(and(eq(memberships.organizationId, o.id), eq(memberships.role, "owner")));
    const [sent] = await db
      .select({ n: count() })
      .from(messages)
      .innerJoin(workspaces, eq(workspaces.id, messages.workspaceId))
      .where(eq(workspaces.organizationId, o.id));
    const masked = owners.map((u) => {
      const [local, domain] = u.email.split("@");
      return `${local.slice(0, 2)}***@${domain}`;
    });
    out(`  holder of ${o.invite}: org made ${o.createdAt.toISOString().slice(0, 10)}, owner ${masked.join(", ") || "none"}, ${sent?.n ?? 0} messages`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(() => closeDb());
}
