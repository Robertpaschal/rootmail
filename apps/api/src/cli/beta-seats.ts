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
import { closeDb } from "@rootmail/db";
import { autoAdmitRemaining, autoSeatRoster } from "../lib/beta-waitlist";

export async function main(out: (line: string) => void = console.log): Promise<void> {
  const seats = await autoAdmitRemaining();
  out(`Beta seats: ${seats.left} of ${seats.limit} left (${seats.used} held)`);
  const roster = await autoSeatRoster();
  const byReason = new Map<string, number>();
  for (const r of roster) byReason.set(r.reason, (byReason.get(r.reason) ?? 0) + 1);
  for (const [reason, n] of [...byReason].sort()) out(`  ${reason}: ${n}`);
  for (const r of roster) out(`  ${r.id} ${r.createdAt.toISOString().slice(0, 10)} @${r.domain} ${r.reason}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(() => closeDb());
}
