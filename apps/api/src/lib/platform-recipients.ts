import { and, desc, eq, sql } from "drizzle-orm";
import { getRedis, platformMailSandboxed, RECIPIENT_UNCONFIRMED, sha256Hex } from "@rootmail/core";
import { db, ensureInternalAccount, messages, senderIdentities } from "@rootmail/db";
import { ensureTesterIdentity, isPlatformAddress, recreateTesterIdentity, TESTER_LINK_TTL_MS, testerIdentityState } from "./ses-provisioning";

/**
 * Is OUR platform mail limited to recipients who have confirmed their address
 * with the provider first? True while rootmail's own SES account is in the
 * sandbox — the same predicate packages/db/src/sending-access.ts uses for
 * customer sends. Anything we mail a stranger (an invite, a verification
 * link) is refused by the provider until they have clicked its confirmation.
 */
export function platformRecipientsRestricted(): boolean {
  return platformMailSandboxed();
}

/**
 * What a person is told when our provider will not deliver to them yet.
 *
 * Product words only: no provider error text, region or configuration names.
 * Google/GitHub works because OAuth sign-in marks an existing account's
 * address verified (upsertOAuthUser) without us emailing anything.
 */
export const UNCONFIRMED_ADDRESS_COPY =
  "We can't email this address yet. While rootmail is in closed beta, our email provider only delivers to addresses " +
  "that have confirmed with it first, so your verification email didn't go through. Look for a confirmation email " +
  "from Amazon Web Services (check spam too), click its link, then press Resend. Or sign in with Google or GitHub " +
  "using this same address — that verifies it straight away.";

/**
 * Did our most recent security email (verification, reset) to this address
 * get refused because the address hasn't confirmed with the provider?
 *
 * Reads what system-mail recorded rather than asking SES, so it is safe on
 * hot paths like /v1/auth/me. A later successful resend replaces the answer.
 */
export async function verificationMailRefused(email: string): Promise<boolean> {
  const { workspaceId } = await ensureInternalAccount();
  const [last] = await db
    .select({ status: messages.status, error: messages.error })
    .from(messages)
    .where(
      and(
        eq(messages.workspaceId, workspaceId),
        eq(messages.toEmail, email.toLowerCase()),
        sql`${messages.metadata}->>'platform_mail_class' = 'security'`,
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return last?.status === "failed" && (last.error ?? "").startsWith(RECIPIENT_UNCONFIRMED);
}

const askedKey = (email: string) => `platform-mail:asked:${sha256Hex(email)}`;

/** Remember that Amazon was just asked to confirm this address, so its link gets its day to work. */
export async function noteConfirmationAsked(email: string): Promise<void> {
  await getRedis().set(askedKey(email.trim().toLowerCase()), "1", "PX", TESTER_LINK_TTL_MS);
}

/**
 * Can our own mail reach this address right now? If not, make sure Amazon's
 * confirmation is on its way to it: a first one for an address Amazon has never
 * seen, a new one when the last link has run out (Amazon never re-sends those by
 * itself, so without this someone who missed it could never be mailed again).
 *
 * When Amazon can't be asked the answer is yes: a refused send is recorded and
 * explained, which beats refusing everyone because of an outage.
 */
export async function canMailNow(email: string): Promise<boolean> {
  if (!platformRecipientsRestricted()) return true;
  const addr = email.trim().toLowerCase();
  const state = await testerIdentityState(addr);
  if (!state.ok || state.value === "verified" || state.value === "not_a_tester") return true;

  if (state.value === "missing") {
    const made = await ensureTesterIdentity(addr);
    if (!made.ok) throw new Error(`address confirmation failed: ${made.reason}`);
    await noteConfirmationAsked(addr);
    return false;
  }
  // A customer's sender address is an identity too. Asking again would reset it.
  const [sender] = await db
    .select({ id: senderIdentities.id })
    .from(senderIdentities)
    .where(sql`lower(${senderIdentities.email}) = ${addr}`)
    .limit(1);
  if (sender || isPlatformAddress(addr)) return false;
  // One new link a day, however often the button is pressed.
  if ((await getRedis().set(askedKey(addr), "1", "PX", TESTER_LINK_TTL_MS, "NX")) === null) return false;
  const again = await recreateTesterIdentity(addr);
  if (!again.ok) throw new Error(`address confirmation failed: ${again.reason}`);
  return false;
}
