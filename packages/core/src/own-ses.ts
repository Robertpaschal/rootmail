import {
  CreateConfigurationSetCommand,
  CreateConfigurationSetEventDestinationCommand,
  CreateEmailIdentityCommand,
  CreateTenantCommand,
  CreateTenantResourceAssociationCommand,
  GetEmailIdentityCommand,
  GetReputationEntityCommand,
  GetTenantCommand,
  ListEmailIdentitiesCommand,
  ListReputationEntitiesCommand,
  type ReputationEntity,
  SESv2Client,
  UpdateReputationEntityCustomerManagedStatusCommand,
} from "@aws-sdk/client-sesv2";
import { CreateTopicCommand, SNSClient, SubscribeCommand } from "@aws-sdk/client-sns";
import { GetCallerIdentityCommand, STSClient } from "@aws-sdk/client-sts";
import { OWN_EVENTS_TOPIC } from "./aws-assume";

/**
 * Work done inside a PLATFORM'S OWN Amazon account.
 *
 * A platform that connects its account keeps everything there: each of its
 * customers' domains is an identity in that account, and each customer is an
 * SES tenant, so Amazon measures, suppresses and pauses them one by one.
 * Amazon leaves the work around tenants to the account owner; this is it.
 *
 * Every function takes the client it should act through and nothing here reads
 * our own credentials, so a mistake can't land in Rootmail's account.
 *
 * Kept out of the core index (import "@rootmail/core/own-ses") so the dashboard
 * bundle never pulls in an AWS client.
 */

export { SESv2Client, SNSClient, STSClient };

type Creds =
  | { accessKeyId: string; secretAccessKey: string }
  | (() => Promise<{ accessKeyId: string; secretAccessKey: string; sessionToken: string; expiration: Date }>);

/**
 * SES allows about one management call a second per account. Adaptive retries
 * wait that out instead of failing a client's setup on the second call.
 */
const PATIENT = { maxAttempts: 8, retryMode: "adaptive" } as const;

export function ownSesClient(region: string, credentials: Creds): SESv2Client {
  return new SESv2Client({ region, credentials, ...PATIENT });
}
export function ownSnsClient(region: string, credentials: Creds): SNSClient {
  return new SNSClient({ region, credentials, ...PATIENT });
}

/** The account these credentials belong to. AWS answers this for anyone; it needs no permission. */
export async function awsAccountId(region: string, credentials: Creds): Promise<string> {
  const who = await new STSClient({ region, credentials }).send(new GetCallerIdentityCommand({}));
  if (!who.Account) throw new Error("AWS didn't say which account those credentials belong to");
  return who.Account;
}

const nameOf = (e: unknown): string => (e as { name?: string })?.name ?? "";
const isExisting = (e: unknown) => /AlreadyExists/.test(nameOf(e));
const isMissing = (e: unknown) => /NotFound/.test(nameOf(e));

/**
 * The permission AWS says is missing ("ses:CreateTenant"), or null when the
 * failure is something else. AWS names the action in its message; when it
 * doesn't, the caller's own guess stands in.
 */
export function missingPermission(e: unknown, fallback = "a permission it needs"): string | null {
  const name = nameOf(e);
  if (!/AccessDenied|NotAuthorized|AuthorizationError/.test(name)) return null;
  return /not authorized to perform:?\s*([a-z0-9]+:[A-Za-z]+)/i.exec((e as Error).message ?? "")?.[1] ?? fallback;
}

// --- Domains ---------------------------------------------------------------

export interface OwnDomain {
  tokens: string[];
  /** Amazon's word for the DKIM records: PENDING, SUCCESS, FAILED, TEMPORARY_FAILURE, NOT_STARTED. */
  dkim: string;
  /** Amazon will accept mail from this domain. */
  verified: boolean;
}

/** What the account knows about a domain, or null when it isn't there. Throws on anything else. */
export async function readOwnDomain(client: SESv2Client, domain: string): Promise<OwnDomain | null> {
  try {
    const got = await client.send(new GetEmailIdentityCommand({ EmailIdentity: domain }));
    return {
      tokens: got.DkimAttributes?.Tokens ?? [],
      dkim: got.DkimAttributes?.Status ?? "PENDING",
      verified: got.VerifiedForSendingStatus === true,
    };
  } catch (e) {
    if (isMissing(e)) return null;
    throw e;
  }
}

/** Add a customer's domain to the platform's account. One that is already there is used as it is. */
export async function ensureOwnDomain(client: SESv2Client, domain: string): Promise<OwnDomain> {
  const existing = await readOwnDomain(client, domain);
  if (existing) return existing;
  try {
    const made = await client.send(new CreateEmailIdentityCommand({
      EmailIdentity: domain,
      DkimSigningAttributes: { NextSigningKeyLength: "RSA_2048_BIT" },
    }));
    if (made.DkimAttributes?.Tokens?.length) {
      return {
        tokens: made.DkimAttributes.Tokens,
        dkim: made.DkimAttributes.Status ?? "PENDING",
        verified: made.VerifiedForSendingStatus === true,
      };
    }
  } catch (e) {
    if (!isExisting(e)) throw e;
  }
  const after = await readOwnDomain(client, domain);
  if (!after) throw new Error(`Amazon accepted ${domain} but doesn't list it yet`);
  return after;
}

/** Every identity the account may send from right now. */
export async function listOwnIdentities(client: SESv2Client): Promise<string[]> {
  const out: string[] = [];
  let NextToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await client.send(new ListEmailIdentitiesCommand({ NextToken, PageSize: 100 }));
    for (const id of res.EmailIdentities ?? []) {
      if (id.IdentityName && id.SendingEnabled && id.VerificationStatus === "SUCCESS") out.push(id.IdentityName.toLowerCase());
    }
    NextToken = res.NextToken;
    if (!NextToken) break;
  }
  return out;
}

// --- Tenants ---------------------------------------------------------------

/** arn:aws:ses:<region>:<account>:<kind>/<name> */
export function sesArn(region: string, accountId: string, kind: "identity" | "configuration-set", name: string): string {
  return `arn:aws:ses:${region}:${accountId}:${kind}/${name}`;
}

/** Our client ids already fit SES's alphabet (letters, digits, - and _, up to 64). */
export function sesTenantName(subTenantId: string): string {
  return `rootmail-${subTenantId}`.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 64);
}

export interface OwnTenant {
  name: string;
  arn: string;
}

/**
 * One SES tenant for one customer, allowed to use the given identities and the
 * account's event set. Its suppression list is its own, so a bounce at one
 * customer doesn't block the address for the others.
 *
 * Idempotent, because it is retried: what exists is kept.
 */
export async function ensureOwnTenant(
  client: SESv2Client,
  input: { name: string; region: string; accountId: string; identities: string[]; configurationSet: string },
): Promise<OwnTenant> {
  let arn: string | undefined;
  try {
    arn = (await client.send(new CreateTenantCommand({
      TenantName: input.name,
      SuppressionAttributes: { SuppressionScope: "TENANT", SuppressedReasons: ["BOUNCE", "COMPLAINT"] },
    }))).TenantArn;
  } catch (e) {
    if (!isExisting(e)) throw e;
  }
  arn ??= (await client.send(new GetTenantCommand({ TenantName: input.name }))).Tenant?.TenantArn;
  if (!arn) throw new Error("Amazon returned no ARN for the tenant");

  const resources = [
    sesArn(input.region, input.accountId, "configuration-set", input.configurationSet),
    ...input.identities.map((i) => sesArn(input.region, input.accountId, "identity", i)),
  ];
  for (const ResourceArn of resources) await associate(client, input.name, ResourceArn);
  return { name: input.name, arn };
}

async function associate(client: SESv2Client, TenantName: string, ResourceArn: string): Promise<void> {
  try {
    await client.send(new CreateTenantResourceAssociationCommand({ TenantName, ResourceArn }));
  } catch (e) {
    if (!isExisting(e)) throw e;
  }
}

/** Let an existing tenant also send as another identity of the account. */
export async function allowIdentityForTenant(
  client: SESv2Client,
  input: { name: string; region: string; accountId: string; identity: string },
): Promise<void> {
  await associate(client, input.name, sesArn(input.region, input.accountId, "identity", input.identity));
}

/**
 * Who stopped a tenant.
 *  - "amazon": Amazon's own team. Only a reply to their support case lifts it.
 *  - "amazon_policy": the account's reputation policy, or someone in the
 *    account's console. The platform can lift it.
 */
export type TenantPauseBy = "amazon" | "amazon_policy";

export interface TenantPause {
  by: TenantPauseBy;
  /** Amazon's own sentence, when it gives one. */
  cause: string | null;
}

/** Null when the tenant may send. */
export function pauseOf(entity: ReputationEntity | undefined): TenantPause | null {
  if (!entity) return null;
  if (entity.AwsSesManagedStatus?.Status === "DISABLED") {
    return { by: "amazon", cause: entity.AwsSesManagedStatus.Cause ?? null };
  }
  if (entity.CustomerManagedStatus?.Status === "DISABLED" || entity.SendingStatusAggregate === "DISABLED") {
    return { by: "amazon_policy", cause: entity.CustomerManagedStatus?.Cause ?? null };
  }
  return null;
}

/** Amazon writes a tenant's ARN with and without its name; the id at the end is what identifies it. */
export function tenantKey(arn: string): string {
  return arn.slice(arn.lastIndexOf("/") + 1);
}

/** Every stopped tenant in the account, by tenantKey. One or two calls however many clients there are. */
export async function listPausedTenants(client: SESv2Client): Promise<Map<string, TenantPause>> {
  const out = new Map<string, TenantPause>();
  let NextToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const res = await client.send(new ListReputationEntitiesCommand({
      Filter: { ENTITY_TYPE: "RESOURCE", SENDING_STATUS: "DISABLED" },
      PageSize: 100,
      NextToken,
    }));
    for (const entity of res.ReputationEntities ?? []) {
      const pause = pauseOf(entity);
      if (entity.ReputationEntityReference && pause) out.set(tenantKey(entity.ReputationEntityReference), pause);
    }
    NextToken = res.NextToken;
    if (!NextToken) break;
  }
  return out;
}

export async function readTenantPause(client: SESv2Client, arn: string): Promise<TenantPause | null> {
  const res = await client.send(new GetReputationEntityCommand({ ReputationEntityType: "RESOURCE", ReputationEntityReference: arn }));
  return pauseOf(res.ReputationEntity);
}

/**
 * Stop or restart one tenant at Amazon. REINSTATED rather than ENABLED on the
 * way back: the findings that stopped it are still open, and with ENABLED the
 * policy would stop it again at once.
 */
export async function setTenantSending(client: SESv2Client, arn: string, on: boolean): Promise<void> {
  await client.send(new UpdateReputationEntityCustomerManagedStatusCommand({
    ReputationEntityType: "RESOURCE",
    ReputationEntityReference: arn,
    SendingStatus: on ? "REINSTATED" : "DISABLED",
  }));
}

/** Amazon refused a send because the tenant is stopped, not because of the message. */
export function isTenantPausedError(e: unknown): boolean {
  const message = e instanceof Error ? e.message : String(e);
  return nameOf(e) === "SendingPausedException" || (/tenant/i.test(message) && /paus|disabled|not (?:enabled|allowed)|suspend/i.test(message));
}

// --- Delivery events --------------------------------------------------------

export const OWN_EVENTS_NAME = OWN_EVENTS_TOPIC;
const EVENT_TYPES = ["SEND", "REJECT", "BOUNCE", "COMPLAINT", "DELIVERY", "OPEN", "CLICK", "DELIVERY_DELAY"] as const;

/** Only the account itself and its own SES may publish. */
export function topicPolicy(topicArn: string, accountId: string): string {
  return JSON.stringify({
    Version: "2012-10-17",
    Statement: [
      {
        Sid: "Owner",
        Effect: "Allow",
        Principal: { AWS: `arn:aws:iam::${accountId}:root` },
        Action: ["sns:Publish", "sns:Subscribe", "sns:GetTopicAttributes", "sns:SetTopicAttributes", "sns:ListSubscriptionsByTopic", "sns:DeleteTopic"],
        Resource: topicArn,
      },
      {
        Sid: "SesEvents",
        Effect: "Allow",
        Principal: { Service: "ses.amazonaws.com" },
        Action: "sns:Publish",
        Resource: topicArn,
        Condition: { StringEquals: { "AWS:SourceAccount": accountId } },
      },
    ],
  });
}

/**
 * The topic Amazon reports deliveries, bounces and complaints to, and the
 * configuration set that feeds it. Made once per account, kept when present.
 * A topic or a set the platform already uses can be passed in; its own set only
 * gains our feed.
 */
export async function ensureOwnEvents(
  ses: SESv2Client,
  sns: SNSClient,
  input: { region: string; accountId: string; configurationSet?: string | null; topicArn?: string | null },
): Promise<{ topicArn: string; configurationSet: string }> {
  const topicArn = input.topicArn || (await ensureOwnTopic(sns, input));
  const set = input.configurationSet || OWN_EVENTS_NAME;
  if (!input.configurationSet) {
    try {
      await ses.send(new CreateConfigurationSetCommand({ ConfigurationSetName: set }));
    } catch (e) {
      if (!isExisting(e)) throw e;
    }
  }
  try {
    await ses.send(new CreateConfigurationSetEventDestinationCommand({
      ConfigurationSetName: set,
      EventDestinationName: "rootmail",
      EventDestination: { Enabled: true, MatchingEventTypes: [...EVENT_TYPES], SnsDestination: { TopicArn: topicArn } },
    }));
  } catch (e) {
    if (!isExisting(e)) throw e;
  }
  return { topicArn, configurationSet: set };
}

async function ensureOwnTopic(sns: SNSClient, at: { region: string; accountId: string }): Promise<string> {
  const expected = `arn:aws:sns:${at.region}:${at.accountId}:${OWN_EVENTS_NAME}`;
  const made = await sns
    .send(new CreateTopicCommand({ Name: OWN_EVENTS_NAME, Attributes: { Policy: topicPolicy(expected, at.accountId) } }))
    // A topic we made earlier whose policy was edited since: keep theirs.
    .catch((e: unknown) => {
      if (!/InvalidParameter/.test(nameOf(e))) throw e;
      return sns.send(new CreateTopicCommand({ Name: OWN_EVENTS_NAME }));
    });
  return made.TopicArn ?? expected;
}

/** Ask SNS to call our address. SNS answers by posting a confirmation there, which the webhook accepts. */
export async function subscribeOwnEvents(sns: SNSClient, topicArn: string, endpoint: string): Promise<void> {
  await sns.send(new SubscribeCommand({
    TopicArn: topicArn,
    Protocol: endpoint.startsWith("http://") ? "http" : "https",
    Endpoint: endpoint,
  }));
}
