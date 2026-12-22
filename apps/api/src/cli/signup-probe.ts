/**
 * signup:probe — the release's stranger check, run on the host inside the new
 * api image by scripts/deploy-canary.sh (CANARY_KEY=mint, open signup only).
 *
 *   pnpm --filter @rootmail/api exec tsx src/cli/signup-probe.ts new-email
 *   pnpm --filter @rootmail/api exec tsx src/cli/signup-probe.ts verify-link <email> [seconds]
 *   pnpm --filter @rootmail/api exec tsx src/cli/signup-probe.ts sandbox <email>
 *   pnpm --filter @rootmail/api exec tsx src/cli/signup-probe.ts delete <email>
 *   pnpm --filter @rootmail/api exec tsx src/cli/signup-probe.ts sweep
 *
 * The canary script does everything a stranger does over HTTP (sign up with no
 * invite code, open the link in the verification email, land on the dashboard,
 * send a first email, delete the account). This CLI only does what a stranger
 * does with their inbox, plus the clean-up:
 *
 * new-email    One fresh probe address on the SES mailbox simulator
 *              (success+signup-probe-<time>-<random>@simulator.amazonses.com).
 *              The simulator accepts the mail and tells SES it was delivered,
 *              so no person owns, confirms or reads an inbox, and AWS keeps
 *              simulator traffic out of our bounce and complaint rates.
 * verify-link  Waits for the verification email to that address in rootmail's
 *              own workspace (platform mail is a real message there) to be
 *              handed to SES ("sent", or "delivered" where the platform
 *              configuration set publishes delivery events; production's
 *              publishes bounces and complaints only), and prints
 *              "status <status>" and "link <path and query>": exactly the
 *              link the email carries.
 * sandbox      Prints "workspace <id>" for the probe account's sandbox, where a
 *              stranger's first test send goes.
 * delete       Removes a probe account outright (organization, its workspaces
 *              and data, then the user). Used when the run fails before the
 *              account deleted itself through the API.
 * sweep        delete, for every probe account older than an hour.
 *
 * Every command refuses an address that is not a probe address, so the worst a
 * wrong argument can do is nothing.
 */
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { and, desc, eq, inArray, like, lt } from "drizzle-orm";
import { closeQueues, closeRedis } from "@rootmail/core";
import { closeDb, db, ensureInternalAccount, memberships, messages, organizations, users, workspaces } from "@rootmail/db";

export const PROBE_PREFIX = "success+signup-probe-";
export const PROBE_DOMAIN = "simulator.amazonses.com";
const PROBE_RE = /^success\+signup-probe-\d{14}-[0-9a-f]{8}@simulator\.amazonses\.com$/;
const STALE_MS = 60 * 60 * 1000;
export const VERIFY_SUBJECT = "Verify your email";
/** SES accepted it (a later bounce or complaint would move it on). */
const HANDED_OVER = new Set(["sent", "delivered"]);

export function isProbeEmail(email: string): boolean {
  return PROBE_RE.test(email.trim().toLowerCase());
}

export function newProbeEmail(now = new Date(), rand = randomBytes(4).toString("hex")): string {
  const stamp = now.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  return `${PROBE_PREFIX}${stamp}-${rand}@${PROBE_DOMAIN}`;
}

/** The path and query of the verify link in a stored verification email, or null. */
export function verifyLinkFrom(html: string | null | undefined): string | null {
  if (!html) return null;
  const m = html.match(/https?:\/\/[^"'\s<>]+(\/verify-email\?token=[A-Za-z0-9%._~-]+)/);
  return m ? m[1] : null;
}

export async function readVerification(email: string): Promise<{ status: string | null; link: string | null }> {
  const internal = await ensureInternalAccount();
  const [row] = await db
    .select({ status: messages.status, html: messages.renderedHtml })
    .from(messages)
    .where(and(eq(messages.workspaceId, internal.workspaceId), eq(messages.toEmail, email), eq(messages.subject, VERIFY_SUBJECT)))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return { status: row?.status ?? null, link: verifyLinkFrom(row?.html) };
}

export async function probeSandbox(email: string): Promise<string | null> {
  const [row] = await db
    .select({ id: workspaces.id })
    .from(users)
    .innerJoin(memberships, eq(memberships.userId, users.id))
    .innerJoin(workspaces, eq(workspaces.organizationId, memberships.organizationId))
    .where(and(eq(users.email, email), eq(workspaces.environment, "test")))
    .limit(1);
  return row?.id ?? null;
}

/** Delete probe accounts (organization first, it cascades; then any user left with no membership). */
export async function deleteProbeAccounts(emails: string[]): Promise<number> {
  const probe = emails.map((e) => e.trim().toLowerCase()).filter(isProbeEmail);
  if (probe.length === 0) return 0;
  const found = await db.select({ id: users.id }).from(users).where(inArray(users.email, probe));
  if (found.length === 0) return 0;
  const userIds = found.map((u) => u.id);
  const orgIds = (
    await db.select({ orgId: memberships.organizationId }).from(memberships).where(inArray(memberships.userId, userIds))
  ).map((m) => m.orgId);
  // Only organizations every member of which is a probe user: never a real account.
  for (const orgId of new Set(orgIds)) {
    const members = await db
      .select({ email: users.email })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .where(eq(memberships.organizationId, orgId));
    if (members.length > 0 && members.every((m) => isProbeEmail(m.email))) {
      await db.delete(organizations).where(eq(organizations.id, orgId));
    }
  }
  let removed = 0;
  for (const id of userIds) {
    const left = await db.select({ id: memberships.id }).from(memberships).where(eq(memberships.userId, id)).limit(1);
    if (left.length === 0) {
      await db.delete(users).where(eq(users.id, id));
      removed += 1;
    }
  }
  return removed;
}

export async function sweepProbeAccounts(now = new Date()): Promise<number> {
  const stale = await db
    .select({ email: users.email })
    .from(users)
    .where(and(like(users.email, `${PROBE_PREFIX}%@${PROBE_DOMAIN}`), lt(users.createdAt, new Date(now.getTime() - STALE_MS))));
  return deleteProbeAccounts(stale.map((u) => u.email));
}

export interface CliIo {
  out: (line: string) => void;
  err: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
}

export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const [cmd, arg, extra] = argv;
  const sleep = io.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  if (cmd === "new-email") {
    io.out(newProbeEmail());
    return 0;
  }
  if (cmd === "sweep") {
    const n = await sweepProbeAccounts();
    io.err(`[signup-probe] swept ${n} stale probe account(s)`);
    return 0;
  }
  if (!arg || !isProbeEmail(arg)) {
    io.err("usage: signup-probe.ts new-email | sweep | verify-link|sandbox|delete <probe address> (probe addresses only)");
    return 2;
  }
  const email = arg.trim().toLowerCase();
  if (cmd === "verify-link") {
    const waitS = Math.min(Math.max(Number(extra ?? 90) || 90, 1), 300);
    let last: { status: string | null; link: string | null } = { status: null, link: null };
    for (let i = 0; i < waitS; i += 2) {
      last = await readVerification(email);
      if (last.link && HANDED_OVER.has(last.status ?? "")) break;
      if (last.status && ["bounced", "complained", "failed", "suppressed"].includes(last.status)) break;
      await sleep(2000);
    }
    io.out(`status ${last.status ?? "none"}`);
    if (last.link) io.out(`link ${last.link}`);
    return last.link && HANDED_OVER.has(last.status ?? "") ? 0 : 1;
  }
  if (cmd === "sandbox") {
    const id = await probeSandbox(email);
    if (!id) { io.err("[signup-probe] no sandbox workspace for that address"); return 1; }
    io.out(`workspace ${id}`);
    return 0;
  }
  if (cmd === "delete") {
    const n = await deleteProbeAccounts([email]);
    io.err(`[signup-probe] deleted ${n} probe account(s)`);
    return 0;
  }
  io.err("usage: signup-probe.ts new-email | sweep | verify-link|sandbox|delete <probe address>");
  return 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  runCli(process.argv.slice(2), {
    out: (l) => process.stdout.write(`${l}\n`),
    err: (l) => process.stderr.write(`${l}\n`),
  })
    .then((code) => { process.exitCode = code; })
    .catch((e) => { process.stderr.write(`[signup-probe] failed: ${e instanceof Error ? e.message : String(e)}\n`); process.exitCode = 1; })
    .finally(async () => { await closeQueues().catch(() => {}); await closeRedis().catch(() => {}); await closeDb().catch(() => {}); });
}
