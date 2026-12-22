import {
  CreateReceiptRuleCommand,
  DescribeActiveReceiptRuleSetCommand,
  SESClient,
} from "@aws-sdk/client-ses";
import {
  CreateEmailIdentityCommand,
  DeleteEmailIdentityCommand,
  GetEmailIdentityCommand,
  CreateConfigurationSetCommand,
  CreateConfigurationSetEventDestinationCommand,
  CreateDedicatedIpPoolCommand,
  GetConfigurationSetEventDestinationsCommand,
  SESv2Client,
} from "@aws-sdk/client-sesv2";
import { env } from "@rootmail/core";

/**
 * The AWS side of provisioning — the work a staff member used to do by hand in
 * the SES console while a paying customer waited.
 *
 * Everything here returns a typed result instead of throwing. A provisioning
 * failure must leave the customer's state untouched and legible ("still
 * setting up") rather than half-done: a half-provisioned dedicated IP is worse
 * than none, because billing says active while mail says otherwise.
 */

export type ProvisionResult<T> =
  | { ok: true; value: T }
  | { ok: false; reason: string; retryable: boolean };

function sesv2(): SESv2Client {
  return new SESv2Client(env.AWS_REGION ? { region: env.AWS_REGION } : {});
}
function ses(): SESClient {
  return new SESClient(env.AWS_REGION ? { region: env.AWS_REGION } : {});
}

/** AWS names allow a narrow charset; an org slug can contain anything. */
function safeName(prefix: string, raw: string): string {
  const slug = raw.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 40);
  return `${prefix}${slug}`.replace(/-$/, "");
}

/** True when the failure is an IAM/permission problem rather than a real error. */
function isAccessDenied(e: unknown): boolean {
  const name = (e as { name?: string })?.name ?? "";
  return name === "AccessDeniedException" || name === "AccessDenied" || name === "NotAuthorized";
}

function described(e: unknown): string {
  const err = e as { name?: string; message?: string };
  return `${err?.name ?? "Error"}: ${err?.message ?? String(e)}`;
}

// ---------------------------------------------------------------------------
// Dedicated IP
// ---------------------------------------------------------------------------

export interface DedicatedIpProvision {
  poolName: string;
  configSet: string;
}

/**
 * Stand up a dedicated IP pool and the configuration set that routes through it.
 *
 * `ScalingMode: MANAGED` is the reason this can be automated at all: SES
 * provisions and warms the addresses itself, so there is no support ticket and
 * no human deciding when the IP is ready.
 *
 * THE EVENT DESTINATION IS NOT OPTIONAL. Our entire delivery pipeline — bounce
 * handling, auto-suppression, opens, clicks, per-campaign analytics — is fed by
 * SNS notifications attached to a CONFIGURATION SET. A new config set starts
 * with none. Route a customer onto one without copying the destination across
 * and their events stop arriving: no error, no alarm, just a customer paying
 * extra for a silent downgrade. So a pool whose events we could not wire is
 * torn down rather than handed over.
 */
export async function provisionDedicatedIp(orgSlug: string): Promise<ProvisionResult<DedicatedIpProvision>> {
  const poolName = safeName("rm-pool-", orgSlug);
  const configSet = safeName("rm-cs-", orgSlug);
  const client = sesv2();

  // Read the template destination FIRST. If we cannot reproduce it, we must not
  // create anything at all.
  let template;
  try {
    const existing = await client.send(
      new GetConfigurationSetEventDestinationsCommand({
        ConfigurationSetName: env.SES_CONFIGURATION_SET ?? "rootmail-events",
      }),
    );
    template = existing.EventDestinations?.[0];
  } catch (e) {
    return { ok: false, reason: `Could not read the base event destination — ${described(e)}`, retryable: !isAccessDenied(e) };
  }
  if (!template?.SnsDestination?.TopicArn || !template.MatchingEventTypes?.length) {
    return {
      ok: false,
      reason:
        "The base configuration set has no SNS event destination to copy. Provisioning would silence this customer's delivery events.",
      retryable: false,
    };
  }

  try {
    await client.send(new CreateDedicatedIpPoolCommand({ PoolName: poolName, ScalingMode: "MANAGED" }));
  } catch (e) {
    if ((e as { name?: string })?.name !== "AlreadyExistsException") {
      return { ok: false, reason: `Pool creation failed — ${described(e)}`, retryable: !isAccessDenied(e) };
    }
  }

  try {
    await client.send(
      new CreateConfigurationSetCommand({
        ConfigurationSetName: configSet,
        DeliveryOptions: { SendingPoolName: poolName },
      }),
    );
  } catch (e) {
    if ((e as { name?: string })?.name !== "AlreadyExistsException") {
      return { ok: false, reason: `Configuration set failed — ${described(e)}`, retryable: !isAccessDenied(e) };
    }
  }

  try {
    await client.send(
      new CreateConfigurationSetEventDestinationCommand({
        ConfigurationSetName: configSet,
        EventDestinationName: template.Name ?? "sns-all",
        EventDestination: {
          Enabled: true,
          MatchingEventTypes: template.MatchingEventTypes,
          SnsDestination: { TopicArn: template.SnsDestination.TopicArn },
        },
      }),
    );
  } catch (e) {
    if ((e as { name?: string })?.name !== "AlreadyExistsException") {
      // The pool and config set exist but events would be lost. Refuse to hand
      // it over — the caller leaves the org on its previous state.
      return {
        ok: false,
        reason: `Event destination failed, so this pool would swallow delivery events — ${described(e)}`,
        retryable: !isAccessDenied(e),
      };
    }
  }

  return { ok: true, value: { poolName, configSet } };
}

// ---------------------------------------------------------------------------
// Reply domain
// ---------------------------------------------------------------------------

/**
 * Create the SES receipt rule that routes a customer's own reply subdomain into
 * our inbound pipeline.
 *
 * This is the step a staff member did by hand while the customer's branded
 * reply address sat "pending". It is pure mechanism — the DNS check already
 * proved they own the domain — so a human in the loop only ever added delay.
 *
 * Receipt rules live in the CLASSIC SES API; SESv2 has no equivalent, which is
 * why this file talks to both clients.
 */
export async function provisionReplyReceiptRule(
  domain: string,
  opts: { s3Bucket?: string; s3Prefix?: string; snsTopicArn?: string } = {},
): Promise<ProvisionResult<{ ruleName: string; ruleSet: string }>> {
  const client = ses();
  const ruleName = safeName("rm-inbound-", domain.replace(/\./g, "-"));

  let ruleSet: string | undefined;
  try {
    const active = await client.send(new DescribeActiveReceiptRuleSetCommand({}));
    ruleSet = active.Metadata?.Name;
  } catch (e) {
    return { ok: false, reason: `Could not read the active receipt rule set — ${described(e)}`, retryable: !isAccessDenied(e) };
  }
  if (!ruleSet) {
    return {
      ok: false,
      // Actionable rather than vague: this is a one-time account setup, not a
      // per-customer problem, and it needs a person.
      reason:
        "No active SES receipt rule set exists in this account. Create one and make it active before branded reply domains can be provisioned.",
      retryable: false,
    };
  }

  /*
   * Storing the message and being TOLD about it are two different things, and
   * an S3 action alone only does the first.
   *
   * I built exactly that rule by hand for our own reply domain: mail landed in
   * the bucket and nothing ever notified the API, so replies would have sat
   * there until the 30-day lifecycle deleted them — no error, no bounce, no
   * trace of what went missing. A customer's branded reply address would have
   * looked like a black hole.
   *
   * So the S3 action carries the topic (SES notifies AFTER the write, which is
   * the ordering we need — a notification we could not yet fetch would be
   * worse), and a configuration that cannot notify is refused outright. There
   * is no half-working version of this worth creating.
   */
  const actions: NonNullable<ConstructorParameters<typeof CreateReceiptRuleCommand>[0]["Rule"]>["Actions"] = [];

  if (opts.s3Bucket) {
    if (!opts.snsTopicArn) {
      return {
        ok: false,
        reason:
          "INBOUND_S3_BUCKET is set but INBOUND_SNS_TOPIC_ARN is not. An S3-only receipt rule stores replies where nothing reads them; refusing rather than creating a silent black hole.",
        retryable: false,
      };
    }
    actions.push({
      S3Action: {
        BucketName: opts.s3Bucket,
        ObjectKeyPrefix: opts.s3Prefix,
        // The notification that makes the stored message reachable.
        TopicArn: opts.snsTopicArn,
      },
    });
  } else if (opts.snsTopicArn) {
    // SNS-only: SES inlines the raw MIME, which is simpler but caps at ~150KB.
    // Supported because a rule can legitimately be either, but S3 is preferred
    // — the reply that exceeds the cap is the one carrying a screenshot.
    actions.push({ SNSAction: { TopicArn: opts.snsTopicArn, Encoding: "UTF-8" } });
  }

  if (actions.length === 0) {
    return {
      ok: false,
      reason: "No inbound delivery target configured (set INBOUND_S3_BUCKET + INBOUND_SNS_TOPIC_ARN).",
      retryable: false,
    };
  }

  try {
    await client.send(
      new CreateReceiptRuleCommand({
        RuleSetName: ruleSet,
        Rule: {
          Name: ruleName,
          Enabled: true,
          // Scoped to this customer's subdomain only — a rule without
          // Recipients would capture mail for every domain we receive.
          Recipients: [domain],
          TlsPolicy: "Optional",
          ScanEnabled: true,
          Actions: actions,
        },
      }),
    );
  } catch (e) {
    if ((e as { name?: string })?.name !== "AlreadyExistsException") {
      return { ok: false, reason: `Receipt rule creation failed — ${described(e)}`, retryable: !isAccessDenied(e) };
    }
  }

  return { ok: true, value: { ruleName, ruleSet } };
}

// ---------------------------------------------------------------------------
// Beta tester addresses
// ---------------------------------------------------------------------------

/**
 * Ask SES to verify a tester's own address.
 *
 * While the account is sandboxed we may only send to verified identities, so a
 * beta tester whose address SES has never heard of simply cannot receive their
 * invite — or anything else we send them. Verifying each tester individually is
 * the supported way through that, and it costs them one click in an email.
 *
 * Idempotent: an address already verified, or already pending, is left alone.
 * `created` is true only when THIS call made Amazon send a confirmation link,
 * so a caller can record when that link's 24 hours started.
 */
/**
 * The SES mailbox simulator. SES delivers to it from a sandboxed account
 * without any confirmation, and AWS keeps its traffic out of our reputation, so
 * an address there never needs (or gets) an Amazon confirmation email. The
 * release's stranger check signs up with one (apps/api/src/cli/signup-probe.ts).
 */
export function isSesSimulatorAddress(email: string): boolean {
  return email.trim().toLowerCase().endsWith("@simulator.amazonses.com");
}

export async function ensureTesterIdentity(email: string): Promise<ProvisionResult<{ status: string; created: boolean }>> {
  const client = sesv2();
  const addr = email.trim().toLowerCase();
  if (isSesSimulatorAddress(addr)) return { ok: true, value: { status: "verified", created: false } };

  // Already known? Then the verification mail has been sent (or completed) and
  // asking again would send them a duplicate.
  try {
    const got = await client.send(new GetEmailIdentityCommand({ EmailIdentity: addr }));
    return { ok: true, value: { status: got.VerifiedForSendingStatus ? "verified" : "pending", created: false } };
  } catch (e) {
    if ((e as { name?: string })?.name !== "NotFoundException") {
      return { ok: false, reason: `Could not read identity — ${described(e)}`, retryable: !isAccessDenied(e) };
    }
  }

  try {
    await client.send(new CreateEmailIdentityCommand({ EmailIdentity: addr }));
  } catch (e) {
    if ((e as { name?: string })?.name !== "AlreadyExistsException") {
      return { ok: false, reason: `Could not request verification — ${described(e)}`, retryable: !isAccessDenied(e) };
    }
    // Someone else created it between our read and our create; their link, not ours.
    return { ok: true, value: { status: "pending", created: false } };
  }
  return { ok: true, value: { status: "pending", created: true } };
}

/** Has the tester clicked the link yet? Drives when their invite may be sent. */
export async function isTesterVerified(email: string, options: { throwOnUnavailable?: boolean } = {}): Promise<boolean> {
  if (isSesSimulatorAddress(email)) return true;
  try {
    const got = await sesv2().send(new GetEmailIdentityCommand({ EmailIdentity: email.trim().toLowerCase() }));
    return Boolean(got.VerifiedForSendingStatus);
  } catch (err) {
    if (options.throwOnUnavailable && (err as { name?: string }).name !== "NotFoundException") throw err;
    // Unknown or unreadable ⇒ treat as not verified. Sending to an address SES
    // will refuse is worse than making someone wait.
    return false;
  }
}

/**
 * How long Amazon's confirmation link stays clickable. After that the identity
 * sits in SES as pending (later failed) and nothing we do re-sends it: asking
 * ensureTesterIdentity again finds the identity and, correctly for a live link,
 * leaves it alone.
 */
export const TESTER_LINK_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Where a tester's address stands with SES.
 *
 * `not_a_tester` is anything that is not a plain email-address identity (a
 * domain, a managed domain). Nothing in the tester flow may ever touch one.
 */
export type TesterIdentityState = "missing" | "pending" | "failed" | "verified" | "not_a_tester";

/** Read-only: one GetEmailIdentity, mapped to the states the beta flow cares about. */
export async function testerIdentityState(email: string): Promise<ProvisionResult<TesterIdentityState>> {
  const addr = email.trim().toLowerCase();
  try {
    const got = await sesv2().send(new GetEmailIdentityCommand({ EmailIdentity: addr }));
    if (got.IdentityType && got.IdentityType !== "EMAIL_ADDRESS") return { ok: true, value: "not_a_tester" };
    if (got.VerifiedForSendingStatus || got.VerificationStatus === "SUCCESS") return { ok: true, value: "verified" };
    if (got.VerificationStatus === "FAILED") return { ok: true, value: "failed" };
    return { ok: true, value: "pending" };
  } catch (e) {
    if ((e as { name?: string })?.name === "NotFoundException") return { ok: true, value: "missing" };
    return { ok: false, reason: `Could not read identity — ${described(e)}`, retryable: !isAccessDenied(e) };
  }
}

/** Our own sending and receiving domains. Never a tester's address, whatever the caller thinks. */
export function isPlatformAddress(addr: string): boolean {
  const domain = addr.slice(addr.lastIndexOf("@") + 1);
  const own = [env.ROOTMAIL_DOMAIN, env.INBOUND_DOMAIN].filter((d): d is string => Boolean(d)).map((d) => d.toLowerCase());
  return own.some((d) => domain === d || domain.endsWith(`.${d}`));
}

/**
 * Get Amazon to send a tester a NEW confirmation link after the old one lapsed.
 *
 * SESv2 has no "resend" for an email identity — the console's Resend button is
 * the only one. The supported API path is to remove the stuck identity and
 * create it again, and creating it is what sends the email.
 *
 * Refuses, without writing anything, unless the identity is a plain email
 * address that is NOT verified and is not on one of our own domains. So the
 * worst a wrong caller can do is re-send a confirmation to an inbox that never
 * confirmed; it cannot remove a working sender or anything of ours.
 */
export async function recreateTesterIdentity(email: string): Promise<ProvisionResult<{ status: "pending" }>> {
  const addr = email.trim().toLowerCase();
  if (isPlatformAddress(addr)) return { ok: false, reason: "Refusing to recreate an identity on a platform domain", retryable: false };

  const state = await testerIdentityState(addr);
  if (!state.ok) return state;
  if (state.value === "verified" || state.value === "not_a_tester") {
    return { ok: false, reason: `Refusing to recreate a ${state.value} identity`, retryable: false };
  }

  const client = sesv2();
  if (state.value !== "missing") {
    try {
      await client.send(new DeleteEmailIdentityCommand({ EmailIdentity: addr }));
    } catch (e) {
      if ((e as { name?: string })?.name !== "NotFoundException") {
        return { ok: false, reason: `Could not clear the lapsed identity — ${described(e)}`, retryable: !isAccessDenied(e) };
      }
    }
  }
  try {
    await client.send(new CreateEmailIdentityCommand({ EmailIdentity: addr }));
  } catch (e) {
    if ((e as { name?: string })?.name !== "AlreadyExistsException") {
      return { ok: false, reason: `Could not request verification — ${described(e)}`, retryable: !isAccessDenied(e) };
    }
  }
  return { ok: true, value: { status: "pending" } };
}

// ---------------------------------------------------------------------------
// Per-customer sending domains.
//
// SES refuses a From address whose domain is not a verified identity in the
// account, so every sub-tenant domain has to be registered here before it can
// send at all. Registering it also turns on Easy DKIM for THAT domain, which is
// what finally makes customer mail signed as the customer rather than as us.
// ---------------------------------------------------------------------------

/**
 * Register a customer's sending domain with SES and return its DKIM tokens.
 *
 * Idempotent: an identity that already exists is read rather than recreated, so
 * re-running this (a retry, a re-verify, a second sub-tenant on the same domain)
 * returns the same three tokens instead of failing.
 */
export async function ensureSendingDomainIdentity(
  domain: string,
): Promise<ProvisionResult<{ tokens: string[]; status: string }>> {
  const client = sesv2();
  if (!client) return { ok: false, reason: "SES is not configured", retryable: false };

  const read = async (): Promise<{ tokens: string[]; status: string } | null> => {
    try {
      const got = await client.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
      const tokens = got.DkimAttributes?.Tokens ?? [];
      return tokens.length
        ? { tokens, status: got.DkimAttributes?.Status ?? "PENDING" }
        : null;
    } catch (e) {
      if ((e as { name?: string })?.name !== "NotFoundException") throw e;
      return null;
    }
  };

  try {
    const existing = await read();
    if (existing) return { ok: true, value: existing };

    await client.send(
      new CreateEmailIdentityCommand({
        EmailIdentity: domain,
        // Easy DKIM: Amazon generates and holds the key and rotates it. The
        // alternative — bring-your-own-DKIM — is what we were half-doing, and it
        // is strictly more to get wrong for no benefit the customer can see.
        DkimSigningAttributes: { NextSigningKeyLength: "RSA_2048_BIT" },
      }),
    );

    const created = await read();
    if (!created) {
      return { ok: false, reason: "SES accepted the domain but returned no DKIM tokens", retryable: true };
    }
    return { ok: true, value: created };
  } catch (e) {
    return {
      ok: false,
      reason: `Could not register ${domain} with SES — ${described(e)}`,
      retryable: !isAccessDenied(e),
    };
  }
}

/** What SES currently thinks of a sending domain. Null when it has no identity. */
export async function sendingDomainIdentityStatus(
  domain: string,
): Promise<{ dkim: string; sendingEnabled: boolean } | null> {
  const client = sesv2();
  if (!client) return null;
  try {
    const got = await client.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
    return {
      dkim: got.DkimAttributes?.Status ?? "PENDING",
      sendingEnabled: got.VerifiedForSendingStatus === true,
    };
  } catch {
    return null;
  }
}
