import { and, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import {
  announceProviderChange,
  BYO_AWAITING_FEEDBACK,
  byoWebhookUrl,
  Errors,
  encryptSecret,
  env,
  isRootmailOwnedDomain,
  mailgunAccountKey,
  maskSecret,
  newId,
  sealCredentials,
  sesAccountKey,
  SMTP_FEEDBACK_LIMITATION,
  smtpAccountKey,
} from "@rootmail/core";
import { betaSenderDomain, byoStateForOrg, db, isPlatformBetaFrom, messages, orgSendingProviders, senderIdentities, subTenants, workspaces } from "@rootmail/db";
import { mailgunSigningKey, type OwnAccount, openOwnAccount, releaseClientsFromAccount, reportMailgunEvents, syncOwnClients } from "@rootmail/db/own-account";
import { requirePermission } from "../lib/permissions";
import { checkSendingCredentials, checkSesRole, checkSmtpCredentials, listSesVerifiedIdentities, type CredentialCheck } from "../lib/provider-check";
import { assumeRoleAvailable, externalIdFor, ownAccountPermissions, ROLE_HINT_PREFIX, ROLE_ARN_RE, rolePermissionsCommand, roleSetupCommand, tenantPolicies } from "@rootmail/core/aws-assume";
import { missingPermission } from "@rootmail/core/own-ses";
import { ownAws } from "../lib/own-aws";
import { ensureDefaultSender, identityVerified } from "../lib/senders";
import { parse } from "../lib/validate";

// Connecting your own sending account.
//
// rootmail's value to a platform that already sends email is the layer above the
// provider — per-client domains, per-client reputation, suppression, isolation,
// proof — not the delivery itself. Letting them keep their own provider means
// their mail leaves on their reputation, under approval they already hold, and
// our provider's opinion of us stops being a gate on their launch.

const sesBody = z.object({
  provider: z.literal("ses"),
  access_key_id: z.string().min(16),
  secret_access_key: z.string().min(16),
  region: z.string().min(2).default("us-east-1"),
  // BYO (flagged orgs only; ignored otherwise).
  configuration_set: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/).optional(),
  sns_topic_arn: z.string().trim().regex(/^arn:aws:sns:[a-z0-9-]+:\d{12}:[A-Za-z0-9_-]{1,256}$/).optional(),
});
const mailgunBody = z.object({
  provider: z.literal("mailgun"),
  api_key: z.string().min(8),
  domain: z.string().min(3),
  region: z.enum(["us", "eu"]).default("us"),
  // BYO (flagged orgs only; ignored otherwise).
  webhook_signing_key: z.string().min(8).optional(),
});
/** SMTP is BYO-only: a flagged org may connect its own server (see lib/provider-check + core/smtp-guard). */
const smtpBody = z.object({
  provider: z.literal("smtp"),
  host: z.string().trim().min(3).max(253),
  port: z.coerce.number().int(),
  username: z.string().min(1).max(320),
  password: z.string().min(1).max(1024),
  /** Domains (or exact addresses) this server may send as. The From must be one of them. */
  sending_domains: z.array(z.string().trim().toLowerCase().min(3).max(320)).min(1).max(20),
});
/**
 * SES through an IAM role the tenant owns (BYO only, and only when ops set
 * BYO_ASSUMER_ROLE_ARN). Stored as provider "ses", so feedback works exactly as
 * with keys: their SNS topic, a confirmed subscription, then sending.
 */
const sesRoleBody = z.object({
  provider: z.literal("ses_role"),
  role_arn: z.string().trim().regex(ROLE_ARN_RE),
  region: z.string().trim().regex(/^[a-z]{2}(-[a-z]+)+-\d$/).default("us-east-1"),
  configuration_set: sesBody.shape.configuration_set,
  sns_topic_arn: sesBody.shape.sns_topic_arn,
});
/** Exactly the pre-BYO schema: what an unflagged org is validated against. */
const legacyConnectBody = z.discriminatedUnion("provider", [sesBody, mailgunBody]);
const connectBody = z.discriminatedUnion("provider", [sesBody, mailgunBody, smtpBody, sesRoleBody]);
type ConnectBody = z.infer<typeof connectBody>;

const SMTP_NOT_AVAILABLE = "SMTP isn't available for this organization.";
const ROLE_NOT_AVAILABLE = "Connecting with an IAM role isn't available for this organization.";

/** What a flagged tenant needs to create the role: our assumer, their external id, the two policies. */
function assumeRoleSetup(orgId: string, connectedRole?: string) {
  const externalId = externalIdFor(orgId);
  if (!assumeRoleAvailable() || !externalId) return null;
  const policies = tenantPolicies(externalId);
  return {
    assumer_role_arn: env.BYO_ASSUMER_ROLE_ARN,
    external_id: externalId,
    trust_policy: policies.trust,
    permissions_policy: policies.permissions,
    setup_command: roleSetupCommand(externalId),
    permissions_command: rolePermissionsCommand(connectedRole),
  };
}

/** The name in "role arn:aws:iam::…:role/path/name · external ID …". */
function connectedRoleName(hint: string | null): string | undefined {
  return hint?.startsWith(ROLE_HINT_PREFIX) ? /:role\/(?:[\w+=,.@/-]*\/)?([\w+=,.@-]+)/.exec(hint)?.[1] : undefined;
}

const BYO_DISCONNECTED_ERROR =
  "Not sent: you disconnected your own provider while this was queued. Nothing was sent through Rootmail's account.";

/** Domains we refuse to route through anyone else's account. */
const ownedExtras = () => [env.INBOUND_DOMAIN, betaSenderDomain()];

/** Recorded when a Mailgun key couldn't set its own domain's webhooks, so they have to be added by hand. */
const MAILGUN_WEBHOOKS = "mailgun:webhooks";

/** Never returns the credentials — only whether they work. */
function serialize(row: typeof orgSendingProviders.$inferSelect) {
  return {
    object: "sending_provider",
    id: row.id,
    provider: row.provider,
    sending_domain: row.sendingDomain,
    status: row.status,
    last_error: row.lastError,
    verified_at: row.verifiedAt,
    last_checked_at: row.lastCheckedAt,
  };
}

/**
 * The BYO view: the same fields plus what a flagged tenant needs. Secrets are
 * never included — only a masked hint.
 */
function serializeByo(row: typeof orgSendingProviders.$inferSelect) {
  return {
    ...serialize(row),
    byo: true,
    credential_hint: row.credentialHint,
    sending_domains: row.sendingDomains ?? [],
    configuration_set: row.configurationSet,
    sns_topic_arn: row.snsTopicArn,
    // SMTP has no event API, so no webhook; bounces go to the tenant's mailbox.
    // Automatic means the account was told where to report, so there's nothing to paste.
    feedback: row.provider === "smtp"
      ? { kind: "none", note: SMTP_FEEDBACK_LIMITATION }
      : { kind: "webhook", automatic: !row.missingPermissions.includes(MAILGUN_WEBHOOKS) },
    assume_role: assumeRoleSetup(row.organizationId, connectedRoleName(row.credentialHint)),
    permissions_policy: ownAccountPermissions(),
    webhook_url: webhookUrl(row),
    // How clients fare in this account. Separate at Amazon means each client has
    // an SES tenant there: its own reputation, suppression list and pause.
    clients:
      row.provider === "ses"
        ? {
            separate: Boolean(row.configurationSet) && row.missingPermissions.length === 0,
            missing_permissions: row.missingPermissions,
            sandbox: row.providerSandbox,
          }
        : null,
  };
}

function webhookUrl(row: typeof orgSendingProviders.$inferSelect): string | null {
  if (!row.webhookToken || row.provider === "smtp") return null;
  return byoWebhookUrl(env.BYO_WEBHOOK_BASE_URL || env.PUBLIC_API_URL, row.webhookToken, row.provider === "mailgun" ? "mailgun" : "ses");
}

const newWebhookToken = () => randomBytes(24).toString("base64url");

/** Flagged save: verified identities, envelope-sealed secret, hint, webhook token. */
async function byoValues(asked: ConnectBody, before: typeof orgSendingProviders.$inferSelect | null, orgId: string, knownSandbox: boolean) {
  if (!env.PROVIDER_CREDENTIALS_KEY) {
    throw Errors.badRequest("Own-provider sending isn't configured on this server yet (no credentials key). Nothing was saved.");
  }
  // Mailgun gives the key it signs events with to a key that may read it. One that
  // may only send can't, and then it has to be pasted.
  const body = asked.provider === "mailgun" && !asked.webhook_signing_key
    ? { ...asked, webhook_signing_key: (await mailgunSigningKey(asked.api_key, asked.region)) ?? undefined }
    : asked;
  let identities: string[];
  let externalId: string | null = null;
  let sandbox = false;
  if (body.provider === "ses" || body.provider === "ses_role") {
    if (body.provider === "ses_role") externalId = externalIdFor(orgId);
    const listed = body.provider === "ses"
      ? await listSesVerifiedIdentities(body)
      : await checkSesRole({ orgId, role_arn: body.role_arn, external_id: externalId!, region: body.region });
    if (!listed.ok) throw Errors.badRequest(`Those credentials didn't work: ${listed.reason}`);
    identities = listed.identities;
    sandbox = "sandbox" in listed ? listed.sandbox === true : knownSandbox;
  } else if (body.provider === "smtp") {
    identities = [...new Set(body.sending_domains.map((d) => d.replace(/\.$/, "")))];
  } else {
    if (!body.webhook_signing_key) {
      throw Errors.badRequest("This API key can't read your Mailgun webhook signing key, so paste that too. Without it we can't tell real bounces and complaints from fake ones, and can't keep your suppression list.");
    }
    identities = [body.domain.toLowerCase()];
  }
  const owned = identities.filter((d) => isRootmailOwnedDomain(d, ownedExtras()));
  if (body.provider === "mailgun" && owned.length) {
    throw Errors.badRequest(`${body.domain} is a Rootmail domain. Connect a domain your Mailgun account owns.`);
  }
  if (body.provider === "smtp" && owned.length) {
    throw Errors.badRequest(`${owned.join(", ")} ${owned.length === 1 ? "is a Rootmail domain" : "are Rootmail domains"}. List only domains your SMTP server sends for.`);
  }
  identities = identities.filter((d) => !owned.includes(d));
  // An Amazon account can start empty: adding a client puts its domain there.
  if (identities.length === 0 && body.provider !== "ses" && body.provider !== "ses_role") {
    throw Errors.badRequest("Your provider has no verified sending domain we can use yet. Verify one there, then connect again.");
  }
  const hint =
    body.provider === "ses_role"
      ? `${ROLE_HINT_PREFIX}${body.role_arn} · external ID ${externalId}`
      : body.provider === "ses"
      ? `${maskSecret(body.access_key_id)} · secret ${maskSecret(body.secret_access_key)}`
      : body.provider === "smtp"
        ? `${body.host.toLowerCase()}:${body.port} · user ${maskSecret(body.username)}`
        : maskSecret(body.api_key);
  const credentials = sealCredentials(
    JSON.stringify(
      body.provider === "ses_role"
        ? { roleArn: body.role_arn, externalId, region: body.region }
        : body.provider === "ses"
        ? { accessKeyId: body.access_key_id, secretAccessKey: body.secret_access_key, region: body.region }
        : body.provider === "smtp"
          ? { host: body.host.toLowerCase(), port: body.port, username: body.username, password: body.password }
          : { apiKey: body.api_key, domain: body.domain, region: body.region, webhookSigningKey: body.webhook_signing_key },
    ),
  );
  const common = {
    credentials,
    credentialHint: hint,
    sendingDomains: identities,
    webhookToken: before?.webhookToken ?? newWebhookToken(),
  };
  if (body.provider === "mailgun") {
    return { ...common, accountKey: mailgunAccountKey(body.api_key, body.region), configurationSet: null, snsTopicArn: null, providerSandbox: false, missingPermissions: [] };
  }
  if (body.provider === "smtp") {
    return { ...common, accountKey: smtpAccountKey(body.host), configurationSet: null, snsTopicArn: null, providerSandbox: false, missingPermissions: [] };
  }
  const events = await sesEvents(body, orgId, externalId);
  // Coming back to an Amazon account we left: it still has our old address, already
  // confirmed, and Amazon confirms an address once. Asking again would wait for an
  // answer that never comes, so it gets a new one.
  const sameTopic = before?.provider === "ses" && before.snsTopicArn === events.snsTopicArn;
  return { ...common, ...events, providerSandbox: sandbox, webhookToken: sameTopic ? common.webhookToken : newWebhookToken() };
}

/**
 * Where Amazon will report deliveries, bounces and complaints, and the
 * configuration set that reports them.
 *
 * With no topic named we make both in the account, so connecting is one role and
 * nothing else. A platform that runs its own topic keeps it. Suppression is
 * mandatory, so an account where neither works can't be connected.
 */
async function sesEvents(
  body: Extract<ConnectBody, { provider: "ses" | "ses_role" }>,
  orgId: string,
  externalId: string | null,
): Promise<{ accountKey: string; configurationSet: string | null; snsTopicArn: string; missingPermissions: string[] }> {
  const session = ownAws.open({
    orgId,
    region: body.region,
    ...(body.provider === "ses_role"
      ? { roleArn: body.role_arn, externalId: externalId! }
      : { accessKeyId: body.access_key_id, secretAccessKey: body.secret_access_key }),
  });
  let accountId: string;
  try {
    accountId = ROLE_ARN_RE.exec(body.provider === "ses_role" ? body.role_arn : "")?.[1] ?? (await session.accountId());
  } catch (e) {
    throw Errors.badRequest(`Those credentials didn't work: ${(e as Error).message}`);
  }
  const accountKey = sesAccountKey(accountId, body.region);
  const where = { region: body.region, accountId, configurationSet: body.configuration_set, topicArn: body.sns_topic_arn };
  if (body.sns_topic_arn) {
    const [, , , topicRegion, topicAccount] = body.sns_topic_arn.split(":");
    if (topicRegion !== body.region || topicAccount !== accountId) {
      throw Errors.badRequest(`That SNS topic is in account ${topicAccount}, ${topicRegion}. Use one in the account and region you're connecting: ${accountId}, ${body.region}.`);
    }
  }
  try {
    const made = await session.ensureEvents(where);
    return { accountKey, configurationSet: made.configurationSet, snsTopicArn: made.topicArn, missingPermissions: [] };
  } catch (e) {
    const permission = missingPermission(e, "sns:CreateTopic");
    // Their own topic still tells us about bounces. What's lost is the per-client
    // separation at Amazon, which the settings page says and can retry.
    if (body.sns_topic_arn) {
      if (!permission) throw Errors.badRequest(`Amazon couldn't connect your SES events to that topic: ${(e as Error).message}`);
      return { accountKey, configurationSet: body.configuration_set ?? null, snsTopicArn: body.sns_topic_arn, missingPermissions: [permission] };
    }
    throw Errors.badRequest(
      permission
        ? `Amazon won't tell us about bounces and complaints without ${permission}, and we can't keep your suppression list without them. Add the permissions shown here and connect again, or name an SNS topic of your own that already receives them.`
        : `Amazon couldn't set up delivery events: ${(e as Error).message}`,
    );
  }
}

/** Ask Amazon to start calling our address. Its confirmation arrives at the webhook and switches sending on. */
async function requestEvents(row: typeof orgSendingProviders.$inferSelect): Promise<boolean> {
  const url = webhookUrl(row);
  const account = openOwnAccount(row);
  if (account?.kind !== "ses" || !url || !row.snsTopicArn) return false;
  try {
    await ownAws.subscribe(account.sns, row.snsTopicArn, url);
    return true;
  } catch {
    return false; // their own topic, without permission to subscribe: the page shows the address to add by hand
  }
}

/** Have the connected domain report to us, and remember whether it does. */
async function noteMailgunReporting(row: typeof orgSendingProviders.$inferSelect, account: Extract<OwnAccount, { kind: "mailgun" }>): Promise<void> {
  const reporting = row.sendingDomain ? await reportMailgunEvents(account, row.sendingDomain).catch(() => false) : false;
  row.missingPermissions = reporting ? [] : [MAILGUN_WEBHOOKS];
  await db.update(orgSendingProviders).set({ missingPermissions: row.missingPermissions }).where(eq(orgSendingProviders.id, row.id));
}

/** Everything that follows a change of account, for clients that are already here. */
async function moveClients(row: typeof orgSendingProviders.$inferSelect, log: { warn: (o: object, m: string) => void }): Promise<number> {
  const account = openOwnAccount(row);
  if (!account) return 0;
  const moved = await releaseClientsFromAccount(row.organizationId, account.key);
  // Amazon takes about a call a second, so this outlives the request. The
  // worker's sweep finishes whatever is left.
  void syncOwnClients(account).catch((err) => log.warn({ err, org: row.organizationId }, "clients not all set up in the connected account yet"));
  return moved;
}

export async function sendingProviderRoutes(app: FastifyInstance): Promise<void> {
  app.get("/v1/sending-provider", async (req) => {
    const byo = await byoStateForOrg(req.auth.workspace.organizationId);
    if (byo.flagged) {
      return byo.connection
        ? serializeByo(byo.connection)
        : {
            object: "sending_provider",
            connected: false,
            byo: true,
            assume_role: assumeRoleSetup(req.auth.workspace.organizationId),
            permissions_policy: ownAccountPermissions(),
            note: "Your mail sends through Rootmail's setup, inside its beta limits. Connect your own account to send without them. You can use both: each address and each client can stay on Rootmail's setup.",
          };
    }
    const [row] = await db
      .select()
      .from(orgSendingProviders)
      .where(eq(orgSendingProviders.organizationId, req.auth.workspace.organizationId))
      .limit(1);
    return row
      ? serialize(row)
      : {
          object: "sending_provider",
          connected: false,
          note: "Your mail is sending through rootmail's own account. Connect your own provider and it will send from yours instead, with your domains, your reputation and your limits.",
        };
  });

  app.post("/v1/sending-provider", async (req) => {
    await requirePermission(req, "domains.manage");
    const body = parse(connectBody, req.body);
    const orgId = req.auth.workspace.organizationId;
    const byo = await byoStateForOrg(orgId);
    // SMTP exists only behind the BYO flag. Unflagged, the request is judged by
    // the pre-BYO schema, so it fails with exactly the validation error it did before.
    if ((body.provider === "smtp" || body.provider === "ses_role") && !byo.flagged) {
      parse(legacyConnectBody, req.body);
      throw Errors.badRequest(body.provider === "smtp" ? SMTP_NOT_AVAILABLE : ROLE_NOT_AVAILABLE);
    }
    if (body.provider === "ses_role" && !assumeRoleAvailable()) throw Errors.badRequest(ROLE_NOT_AVAILABLE);

    // Checked BEFORE it is stored. A credential that fails here would fail
    // mid-campaign otherwise, and "we saved it, it just doesn't work" is the
    // worst version of this feature.
    // An IAM role is checked inside byoValues (assume, GetAccount, list identities).
    const check = body.provider === "smtp"
      ? await checkSmtpCredentials(body)
      : body.provider === "ses_role"
        ? ({ ok: true } as CredentialCheck)
        : await checkSendingCredentials(body, { allowSandbox: byo.flagged });
    if (!check.ok) {
      throw Errors.badRequest(`Those credentials didn't work: ${check.reason}`);
    }

    if (byo.flagged) {
      const extra = await byoValues(body, byo.connection, orgId, check.sandbox === true);
      const storedAs = body.provider === "ses_role" ? "ses" : body.provider;
      const now = new Date();
      const alreadyReporting = byo.connection?.status === "active" && byo.connection.snsTopicArn === extra.snsTopicArn;
      const values = {
        provider: storedAs,
        sendingDomain: extra.sendingDomains[0] ?? null,
        // SES sends only once its SNS topic has confirmed the subscription to
        // our URL — suppression is mandatory, so no feedback means no sending.
        // A new key for a topic that already reports to us changes nothing there,
        // and Amazon won't confirm the same subscription twice.
        status: storedAs === "ses" && !alreadyReporting ? BYO_AWAITING_FEEDBACK : "active",
        lastError: null,
        lastCheckedAt: now,
        verifiedAt: now,
        updatedAt: now,
        ...extra,
      };
      const [row] = byo.connection
        ? await db.update(orgSendingProviders).set(values).where(eq(orgSendingProviders.id, byo.connection.id)).returning()
        : await db.insert(orgSendingProviders).values({ id: newId("sendingProvider"), organizationId: orgId, ...values }).returning();
      const mailgun = storedAs === "mailgun" ? openOwnAccount(row!) : null;
      if (mailgun?.kind === "mailgun") await noteMailgunReporting(row!, mailgun);
      await announceProviderChange(orgId);
      const asked = row!.status === BYO_AWAITING_FEEDBACK && (await requestEvents(row!));
      const moved = await moveClients(row!, req.log);
      return {
        ...serializeByo(row!),
        clients_moving: moved,
        note: body.provider === "smtp"
          ? `Connected. We sent nothing; your server accepted a secure login. Sending as: ${extra.sendingDomains.join(", ")}. ${SMTP_FEEDBACK_LIMITATION}`
          : storedAs === "ses"
          ? alreadyReporting
            ? "Saved. Sending carries on with the new credentials."
            : asked
            ? `Saved. We sent nothing. Amazon is confirming that bounces and complaints reach us, and sending starts as soon as it does, usually within a minute.`
            : `Saved. We sent nothing. Subscribe the URL below to your SNS topic; sending starts when the subscription confirms.`
          : `Connected. We sent nothing; we checked that the credentials work and found ${extra.sendingDomains.length} verified identit${extra.sendingDomains.length === 1 ? "y" : "ies"}. ${row!.missingPermissions.length ? "This key can't set webhooks, so point them at the URL below." : "Bounces, complaints, opens and clicks report back by themselves."}`,
      };
    }

    // Unreachable (refused above for unflagged orgs); narrows the type.
    if (body.provider === "smtp" || body.provider === "ses_role") throw Errors.badRequest(SMTP_NOT_AVAILABLE);
    const credentials = encryptSecret(
      JSON.stringify(
        body.provider === "ses"
          ? { accessKeyId: body.access_key_id, secretAccessKey: body.secret_access_key, region: body.region }
          : { apiKey: body.api_key, domain: body.domain, region: body.region },
      ),
    );
    const sendingDomain = body.provider === "mailgun" ? body.domain : (check.domain ?? null);
    const now = new Date();

    const [existing] = await db
      .select({ id: orgSendingProviders.id })
      .from(orgSendingProviders)
      .where(eq(orgSendingProviders.organizationId, orgId))
      .limit(1);

    const values = {
      provider: body.provider,
      credentials,
      sendingDomain,
      status: "active",
      lastError: null,
      lastCheckedAt: now,
      verifiedAt: now,
      updatedAt: now,
    };

    const [row] = existing
      ? await db
          .update(orgSendingProviders)
          .set(values)
          .where(eq(orgSendingProviders.id, existing.id))
          .returning()
      : await db
          .insert(orgSendingProviders)
          .values({ id: newId("sendingProvider"), organizationId: orgId, ...values })
          .returning();

    await announceProviderChange(orgId);
    return {
      ...serialize(row),
      note: `Connected. New mail sends through your own ${body.provider === "ses" ? "Amazon SES" : "Mailgun"} account, on your reputation and your limits, not ours.`,
    };
  });

  // Look again: after adding a permission, leaving Amazon's sandbox, or verifying
  // a domain over there. Changes nothing that already works.
  app.post("/v1/sending-provider/check", async (req) => {
    await requirePermission(req, "domains.manage");
    const orgId = req.auth.workspace.organizationId;
    const { connection } = await byoStateForOrg(orgId);
    if (!connection) throw Errors.notFound("No sending provider is connected.");
    const account = openOwnAccount(connection);
    if (!account) throw Errors.badRequest("The saved credentials can't be read any more. Connect the account again.");
    const set: Partial<typeof orgSendingProviders.$inferInsert> = { lastCheckedAt: new Date(), updatedAt: new Date() };
    if (account.kind === "ses") {
      const look = await ownAws.look(account);
      if (!look.ok) {
        await db.update(orgSendingProviders).set({ ...set, lastError: look.reason }).where(eq(orgSendingProviders.id, connection.id));
        throw Errors.badRequest(`Your AWS account refused the check: ${look.reason}`);
      }
      Object.assign(set, {
        sendingDomains: look.identities.filter((d) => !isRootmailOwnedDomain(d, ownedExtras())),
        providerSandbox: look.sandbox,
        missingPermissions: look.missing,
        configurationSet: look.configurationSet ?? connection.configurationSet,
        accountKey: account.key,
        lastError: null,
      });
    }
    if (account.kind === "mailgun") {
      await noteMailgunReporting(connection, account);
      set.missingPermissions = connection.missingPermissions;
    }
    const [row] = await db.update(orgSendingProviders).set(set).where(eq(orgSendingProviders.id, connection.id)).returning();
    if (row!.status === BYO_AWAITING_FEEDBACK) await requestEvents(row!);
    await announceProviderChange(orgId);
    const again = openOwnAccount(row!);
    if (again) void syncOwnClients(again).catch((err) => req.log.warn({ err, org: orgId }, "clients not all set up in the connected account yet"));
    return serializeByo(row!);
  });

  app.delete("/v1/sending-provider", async (req) => {
    await requirePermission(req, "domains.manage");
    const orgId = req.auth.workspace.organizationId;
    const [row] = await db
      .select()
      .from(orgSendingProviders)
      .where(eq(orgSendingProviders.organizationId, orgId))
      .limit(1);
    if (!row) throw Errors.notFound("No sending provider is connected.");

    await db.delete(orgSendingProviders).where(eq(orgSendingProviders.id, row.id));
    const moved = await releaseClientsFromAccount(orgId, null);
    // Addresses their account vouched for mean nothing in ours until their
    // mailbox confirms them here too.
    const senders = await db.select().from(senderIdentities)
      .where(and(eq(senderIdentities.organizationId, orgId), eq(senderIdentities.status, "verified")));
    for (const s of senders) {
      if (isPlatformBetaFrom(s.email) || (await identityVerified(s.email))) continue;
      await db.update(senderIdentities).set({ status: "pending", verifiedAt: null, isDefault: false }).where(eq(senderIdentities.id, s.id));
    }
    await ensureDefaultSender(orgId);
    // Flagged: mail already queued was admitted for THEIR account (beta cap
    // lifted). It must not drain onto ours after a disconnect.
    const byo = await byoStateForOrg(orgId);
    if (byo.flagged) {
      await db
        .update(messages)
        .set({ status: "failed", error: BYO_DISCONNECTED_ERROR, updatedAt: new Date() })
        .where(and(
          eq(messages.status, "queued"),
          inArray(messages.workspaceId, db.select({ id: workspaces.id }).from(workspaces).where(eq(workspaces.organizationId, orgId))),
          // What was set to leave through Rootmail was counted there and carries on.
          notInArray(sql`lower(${messages.fromEmail})`, db.select({ e: sql`lower(${senderIdentities.email})` }).from(senderIdentities)
            .where(and(eq(senderIdentities.organizationId, orgId), eq(senderIdentities.sendsThrough, "rootmail")))),
          or(isNull(messages.subTenantId), notInArray(messages.subTenantId, db.select({ id: subTenants.id }).from(subTenants).where(eq(subTenants.sendsThrough, "rootmail")))),
        ));
    }
    await announceProviderChange(orgId);
    return {
      object: "sending_provider",
      disconnected: true,
      clients_moving: moved,
      note: moved
        ? `Your mail will send through Rootmail's own account again, subject to its limits. ${moved} client${moved === 1 ? "" : "s"} set up in your account can't send until ${moved === 1 ? "its domain is" : "their domains are"} verified here.`
        : "Your mail will send through rootmail's own account again, subject to its limits.",
    };
  });
}
