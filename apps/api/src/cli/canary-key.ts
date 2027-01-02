/**
 * canary:key — a short-lived API key for the release canary, run on the host
 * inside the api image by scripts/deploy-canary.sh (CANARY_KEY=mint).
 *
 *   pnpm --filter @rootmail/api exec tsx src/cli/canary-key.ts mint
 *   pnpm --filter @rootmail/api exec tsx src/cli/canary-key.ts revoke <key id>
 *
 * mint   Creates one live key on the release-canary account's production
 *        workspace, named "release canary <timestamp>", and prints exactly
 *        one line to stdout:
 *        "<key id> <key>". The canary script writes that line straight into
 *        a 0600 file; nothing else is printed to stdout. Before minting, any
 *        canary key older than an hour that is still live is revoked, so a
 *        run that died before its cleanup cannot leave a working key behind.
 * revoke Revokes the named key if, and only if, it is a release-canary key.
 *
 * The release-canary account is created on first use and reused after. It is
 * a customer-shaped account on purpose: rootmail's own (internal) org takes a
 * different path in the worker (the platform configuration set, untracked
 * links), so a canary sending as rootmail would not exercise what customers
 * use. It is flagged beta (every feature, ROOTMAIL_ROUTE_DAILY_CAP a day) but has
 * no invite, so it never takes a tester seat. Its owner address is on our own
 * test domain, is never mailed, and has no password, so nobody can sign in.
 *
 * The canary sends only to the SES mailbox simulator test alias, so no person
 * has to own, confirm or read an inbox, and no human handles the key.
 */
import { pathToFileURL } from "node:url";
import { and, eq, isNull, like, lt } from "drizzle-orm";
import { closeQueues, closeRedis, generateApiKey, newId } from "@rootmail/core";
import { apiKeys, closeDb, db, memberships, organizations, users, workspaces } from "@rootmail/db";
import { provisionAccount } from "../lib/auth";

export const CANARY_KEY_NAME_PREFIX = "release canary ";
export const CANARY_ACCOUNT_EMAIL = "release-canary@test.rootmail.dev";

/** The release-canary account's live workspace, created once and reused. */
export async function ensureCanaryWorkspace(now = new Date()): Promise<string> {
  const [existing] = await db
    .select({ workspaceId: workspaces.id })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(workspaces, eq(workspaces.organizationId, memberships.organizationId))
    .where(and(eq(users.email, CANARY_ACCOUNT_EMAIL), eq(workspaces.environment, "live")))
    .limit(1);
  if (existing) return existing.workspaceId;
  const account = await provisionAccount({
    email: CANARY_ACCOUNT_EMAIL,
    passwordHash: null,
    name: "Release canary",
    organizationName: "rootmail release canary",
  });
  await db.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, account.user.id));
  await db.update(organizations).set({ isBeta: true, onboardingCompletedAt: now }).where(eq(organizations.id, account.organizationId));
  return account.production.id;
}
const STALE_MS = 60 * 60 * 1000;

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
}

export async function revokeStaleCanaryKeys(now = new Date()): Promise<number> {
  const rows = await db
    .update(apiKeys)
    .set({ revokedAt: now })
    .where(and(
      like(apiKeys.name, `${CANARY_KEY_NAME_PREFIX}%`),
      isNull(apiKeys.revokedAt),
      lt(apiKeys.createdAt, new Date(now.getTime() - STALE_MS)),
    ))
    .returning({ id: apiKeys.id });
  return rows.length;
}

export async function mintCanaryKey(now = new Date()): Promise<{ id: string; key: string; workspaceId: string }> {
  await revokeStaleCanaryKeys(now);
  const workspaceId = await ensureCanaryWorkspace(now);
  const generated = generateApiKey("live");
  const id = newId("apiKey");
  await db.insert(apiKeys).values({
    id,
    workspaceId,
    name: `${CANARY_KEY_NAME_PREFIX}${now.toISOString()}`,
    prefix: generated.prefix,
    last4: generated.last4,
    keyHash: generated.hash,
    mode: "live",
  });
  return { id, key: generated.key, workspaceId };
}

export async function revokeCanaryKey(id: string, now = new Date()): Promise<boolean> {
  const rows = await db
    .update(apiKeys)
    .set({ revokedAt: now })
    .where(and(eq(apiKeys.id, id), like(apiKeys.name, `${CANARY_KEY_NAME_PREFIX}%`)))
    .returning({ id: apiKeys.id });
  return rows.length === 1;
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const [cmd, arg] = argv;
  if (cmd === "mint") {
    const k = await mintCanaryKey();
    io.out(`${k.id} ${k.key}`);
    io.err(`[canary-key] minted ${k.id} on the release-canary workspace`);
    return 0;
  }
  if (cmd === "revoke" && arg) {
    const ok = await revokeCanaryKey(arg);
    io.err(ok ? `[canary-key] revoked ${arg}` : `[canary-key] ${arg} is not a release-canary key; nothing revoked`);
    return ok ? 0 : 1;
  }
  io.err("usage: canary-key.ts mint | revoke <key id>");
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  runCli(process.argv.slice(2), {
    out: (l) => process.stdout.write(`${l}\n`),
    err: (l) => process.stderr.write(`${l}\n`),
  })
    .then((code) => { process.exitCode = code; })
    .catch((e) => { process.stderr.write(`[canary-key] failed: ${e instanceof Error ? e.message : String(e)}\n`); process.exitCode = 1; })
    .finally(async () => { await closeQueues().catch(() => {}); await closeRedis().catch(() => {}); await closeDb().catch(() => {}); });
}
