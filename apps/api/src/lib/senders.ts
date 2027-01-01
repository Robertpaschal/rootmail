import {
  CreateEmailIdentityCommand,
  DeleteEmailIdentityCommand,
  GetEmailIdentityCommand,
  SESv2Client,
} from "@aws-sdk/client-sesv2";
import { and, asc, desc, eq } from "drizzle-orm";
import { announceProviderChange, byoFromIsAClients, byoFromNotVerified, Errors, env, getRedis, isRootmailOwnedDomain, ownFromAllowed, type SendsThrough } from "@rootmail/core";
import { listOwnIdentities } from "@rootmail/core/own-ses";
import { betaAddressOrgId, betaSenderDomain, byoStateForOrg, choseRootmail, clientDomainIn, db, isAnotherClientsDomain, orgSendingProviders, senderIdentities, type SenderIdentity, type SubTenant } from "@rootmail/db";
import { addMailgunDomain, openOwnAccount } from "@rootmail/db/own-account";

// Own-address sending: an org adds e.g. hello@acme.com, SES emails that mailbox a
// confirmation link (CreateEmailIdentity), and once confirmed the address may be
// used as a From on sends. In mock mode (DNS_VERIFY_MODE=mock — local/demo, no
// AWS), the flow is simulated: create → pending, check → verified.

const MOCK = env.DNS_VERIFY_MODE === "mock";

const ses = new SESv2Client(env.AWS_REGION ? { region: env.AWS_REGION } : {});

/** Ask SES to start email-identity verification (SES sends the confirmation mail). */
export async function startIdentityVerification(email: string): Promise<void> {
  if (MOCK) return;
  try {
    await ses.send(new CreateEmailIdentityCommand({ EmailIdentity: email }));
  } catch (err) {
    // Already-exists is fine — re-adding just re-checks status later.
    if ((err as { name?: string }).name !== "AlreadyExistsException") throw err;
  }
}

/** Query SES for the identity's verification status. */
export async function identityVerified(email: string): Promise<boolean> {
  if (MOCK) return true;
  try {
    const res = await ses.send(new GetEmailIdentityCommand({ EmailIdentity: email }));
    return res.VerifiedForSendingStatus === true;
  } catch {
    return false;
  }
}

/** A managed beta sender inherits the platform domain's actual DKIM identity. */
export async function betaSendingDomainReady(): Promise<boolean> {
  if (env.DNS_VERIFY_MODE === "mock") return true;
  const identity = await ses.send(new GetEmailIdentityCommand({ EmailIdentity: env.ROOTMAIL_DOMAIN }));
  return identity.VerifiedForSendingStatus === true && identity.DkimAttributes?.Status === "SUCCESS" && identity.DkimAttributes?.SigningEnabled === true;
}

/** Remove the identity from SES (best-effort — the row is the source of truth). */
export async function removeIdentity(email: string): Promise<void> {
  if (MOCK) return;
  await ses
    .send(new DeleteEmailIdentityCommand({ EmailIdentity: email }))
    .catch(() => undefined);
}

/** Make one verified identity the org's default, clearing the flag on the rest. */
export async function setDefaultSender(organizationId: string, id: string): Promise<void> {
  await db
    .update(senderIdentities)
    .set({ isDefault: false })
    .where(eq(senderIdentities.organizationId, organizationId));
  await db.update(senderIdentities).set({ isDefault: true }).where(eq(senderIdentities.id, id));
}

/** After a verify or delete, guarantee the org has exactly one default among its
 * verified identities (promote the earliest if the default is gone). */
export async function ensureDefaultSender(organizationId: string): Promise<void> {
  const verified = await db
    .select({ id: senderIdentities.id, isDefault: senderIdentities.isDefault })
    .from(senderIdentities)
    .where(and(eq(senderIdentities.organizationId, organizationId), eq(senderIdentities.status, "verified")))
    .orderBy(asc(senderIdentities.createdAt));
  if (verified.length === 0) return;
  if (verified.some((v) => v.isDefault)) return;
  await db.update(senderIdentities).set({ isDefault: true }).where(eq(senderIdentities.id, verified[0].id));
}

/** Is this exact address a VERIFIED sender identity of the org? */
export async function verifiedSenderFor(
  organizationId: string,
  email: string,
): Promise<SenderIdentity | null> {
  const [row] = await db
    .select()
    .from(senderIdentities)
    .where(
      and(
        eq(senderIdentities.organizationId, organizationId),
        eq(senderIdentities.email, email.toLowerCase()),
        eq(senderIdentities.status, "verified"),
      ),
    )
    .limit(1);
  return row ?? null;
}

/**
 * Refuse a From address the organization does not actually control.
 *
 * Extracted from the single-send route because campaigns accepted ANY
 * `from_email` and never checked it. SES identity verification is ACCOUNT-wide,
 * so that was not merely cosmetic: once any customer verified
 * `billing@acme.com`, a different customer's campaign could send as it and SES
 * would happily accept — and `support@<our domain>` was always accepted, letting
 * a customer send mail that appears to come from us.
 *
 * One implementation, two callers, so the rule cannot drift between the path a
 * developer uses and the path the dashboard uses.
 */
export async function assertSenderAllowed(opts: {
  fromEmail: string;
  organizationId: string | null;
  /** The sub-tenant this send belongs to, if any — its verified domain counts. */
  subTenantDomain?: string | null;
}): Promise<void> {
  const fromDomain = opts.fromEmail.split("@")[1]?.toLowerCase() ?? "";
  if (opts.subTenantDomain && fromDomain === opts.subTenantDomain.toLowerCase()) return;
  if (opts.fromEmail.toLowerCase() === `no-reply@${env.ROOTMAIL_DOMAIN.toLowerCase()}`) return;
  if (opts.organizationId && (await verifiedSenderFor(opts.organizationId, opts.fromEmail))) return;
  // A beta address moved from the apex (beta+<org>@rootmail.io) to the reply
  // subdomain stays usable in either form by ITS org, so an integration that
  // hard-coded the old From keeps sending. The org id in the address must be
  // this org's, and the org must have activated its beta address.
  const betaOrg = betaAddressOrgId(opts.fromEmail);
  if (opts.organizationId && betaOrg && betaOrg === opts.organizationId.toLowerCase()) {
    const verified = await db
      .select({ email: senderIdentities.email })
      .from(senderIdentities)
      .where(and(eq(senderIdentities.organizationId, opts.organizationId), eq(senderIdentities.status, "verified")));
    if (verified.some((s) => betaAddressOrgId(s.email) === betaOrg)) return;
  }
  throw Errors.validation(
    `"${opts.fromEmail}" isn't a verified sender for this organization. Verify it under Settings → Sending, or leave From empty to use your workspace address.`,
  );
}

/**
 * Bring your own provider: when a flagged org's own provider is active, the From
 * must be an identity THAT provider verified (this replaces assertSenderAllowed,
 * which is about OUR account). Returns true when this From leaves through their
 * provider, false when it leaves through ours, because none is connected or
 * because it was set up that way, and assertSenderAllowed should decide.
 *
 * One rule for single sends and campaigns, so admission can't drift from the
 * worker. No query at all while BYO_PROVIDER_ENABLED is off.
 */
export async function assertByoFromAllowed(
  organizationId: string,
  fromEmail: string,
  client: SubTenant | null = null,
  /** The choice being made now, before it is saved. */
  choosing?: SendsThrough,
): Promise<boolean> {
  const byo = await byoStateForOrg(organizationId);
  if (!(byo.flagged && byo.connection?.status === "active")) return false;
  const connection = byo.connection;
  if (!choosing && (await choseRootmail(organizationId, fromEmail, client?.id ?? null))) return false;
  const clientDomain = clientDomainIn(connection, client);
  const belongsToAnotherClient = await isAnotherClientsDomain(organizationId, fromEmail, client?.id ?? null);
  const allowed = (verified: string[] | null) => ownFromAllowed({ fromEmail, verified, clientDomain, belongsToAnotherClient });
  if (allowed(connection.sendingDomains)) return true;
  if (belongsToAnotherClient) throw Errors.badRequest(byoFromIsAClients(fromEmail));
  // The list was read when they connected. They may have verified this since.
  const now = await refreshIdentities(connection, fromEmail);
  if (now && allowed(now)) return true;
  throw Errors.badRequest(byoFromNotVerified(fromEmail, now ?? connection.sendingDomains ?? []));
}

/**
 * Ask the account again, at most once a minute. Amazon lists everything it
 * verified; Mailgun is asked about the one domain. Null: nothing new.
 */
async function refreshIdentities(connection: typeof orgSendingProviders.$inferSelect, fromEmail: string): Promise<string[] | null> {
  const account = openOwnAccount(connection);
  if (!account || account.kind === "smtp") return null;
  const domain = fromEmail.split("@")[1]?.trim().toLowerCase() ?? "";
  if (account.kind === "mailgun" && (!domain || isRootmailOwnedDomain(domain, [env.INBOUND_DOMAIN, betaSenderDomain()]))) return null;
  const first = await getRedis().set(`byo:identities:${connection.id}${account.kind === "mailgun" ? `:${domain}` : ""}`, "1", "EX", 60, "NX").catch(() => null);
  if (first === null) return null;
  const listed = account.kind === "ses"
    ? await listOwnIdentities(account.ses).catch(() => null)
    : (await addMailgunDomain(account, domain).catch(() => false))
      ? [...new Set([...(connection.sendingDomains ?? []), domain])]
      : null;
  if (!listed) return null;
  const identities = listed.filter((d) => !isRootmailOwnedDomain(d, [env.INBOUND_DOMAIN, betaSenderDomain()]));
  await db.update(orgSendingProviders).set({ sendingDomains: identities, updatedAt: new Date() }).where(eq(orgSendingProviders.id, connection.id));
  await announceProviderChange(connection.organizationId);
  return identities;
}
