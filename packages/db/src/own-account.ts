import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import {
  env,
  byoWebhookUrl,
  mailgunAccountKey,
  openCredentials,
  type ProviderDnsRecord,
  sesAccountKey,
  smtpAccountKey,
} from "@rootmail/core";
import { ASSUME_ROLE_REFRESH_MS, awsAssume, type AssumedCredentials } from "@rootmail/core/aws-assume";
import {
  ensureOwnDomain,
  ensureOwnTenant,
  listPausedTenants,
  missingPermission,
  ownSesClient,
  ownSnsClient,
  readOwnDomain,
  type SESv2Client,
  sesTenantName,
  setTenantSending,
  type SNSClient,
  tenantKey,
  type TenantPause,
} from "@rootmail/core/own-ses";
import { db } from "./client";
import { orgSendingProviders, type SubTenant, subTenants, workspaces } from "./schema";
import { byoStateForOrg } from "./sending-access";

// Clients inside a platform's own sending account.
//
// A platform that connects its Amazon (or Mailgun, or SMTP) account expects its
// customers' domains to live there, not in Rootmail's. This is the one place
// that puts them there, keeps them there and reads what the provider says about
// them. The API calls it when someone presses a button; the worker's sweep calls
// it for everything that changed while nobody was looking.

export type Connection = typeof orgSendingProviders.$inferSelect;

export type OwnAccount =
  | { kind: "ses"; conn: Connection; key: string; region: string; accountId: string; ses: SESv2Client; sns: SNSClient }
  | { kind: "mailgun"; conn: Connection; key: string; apiKey: string; base: string }
  | { kind: "smtp"; conn: Connection; key: string };

const str = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/** One assumed session shared by every call made through this object. */
function roleSession(orgId: string, roleArn: string, externalId: string) {
  let held: AssumedCredentials | null = null;
  return async (): Promise<AssumedCredentials> => {
    if (held && held.expiration.getTime() - Date.now() > ASSUME_ROLE_REFRESH_MS) return held;
    held = await awsAssume.assumeTenantRole({ orgId, roleArn, externalId });
    return held;
  };
}

export const mailgunBase = (region: unknown) =>
  region === "eu" ? "https://api.eu.mailgun.net" : "https://api.mailgun.net";

/** Open a stored connection for management calls. Null when it can't be read or predates account keys and can't be placed. */
export function openOwnAccount(conn: Connection): OwnAccount | null {
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(openCredentials(conn.credentials)) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (conn.provider === "ses") {
    const region = str(c.region) ? c.region : "us-east-1";
    // The account number: from the key we stored, else from an ARN that names it.
    const accountId =
      /^ses:(\d{12}):/.exec(conn.accountKey ?? "")?.[1] ??
      /^arn:aws:iam::(\d{12}):/.exec(str(c.roleArn) ? c.roleArn : "")?.[1] ??
      /^arn:aws:sns:[^:]+:(\d{12}):/.exec(conn.snsTopicArn ?? "")?.[1];
    if (!accountId) return null;
    const credentials =
      str(c.roleArn) && str(c.externalId)
        ? roleSession(conn.organizationId, c.roleArn, c.externalId)
        : str(c.accessKeyId) && str(c.secretAccessKey)
          ? { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey }
          : null;
    if (!credentials) return null;
    return {
      kind: "ses",
      conn,
      key: sesAccountKey(accountId, region),
      region,
      accountId,
      ses: ownSesClient(region, credentials),
      sns: ownSnsClient(region, credentials),
    };
  }
  if (conn.provider === "mailgun" && str(c.apiKey)) {
    const region = c.region === "eu" ? "eu" : "us";
    return { kind: "mailgun", conn, key: mailgunAccountKey(c.apiKey, region), apiKey: c.apiKey, base: mailgunBase(region) };
  }
  if (conn.provider === "smtp" && str(c.host)) return { kind: "smtp", conn, key: smtpAccountKey(c.host) };
  return null;
}

/**
 * The account a workspace's clients belong in, or null for Rootmail's own.
 * The Sandbox workspace never touches it: trying things out must not add
 * domains to somebody's production Amazon account.
 */
export async function ownAccountForWorkspace(workspace: { organizationId: string; environment: string }): Promise<OwnAccount | null> {
  if (workspace.environment !== "live") return null;
  const { flagged, connection } = await byoStateForOrg(workspace.organizationId);
  return flagged && connection ? openOwnAccount(connection) : null;
}

/** The account this one client belongs in, or null when it sends through Rootmail's setup. */
export async function ownAccountForClient(
  workspace: { organizationId: string; environment: string },
  client: Pick<SubTenant, "sendsThrough">,
): Promise<OwnAccount | null> {
  return client.sendsThrough === "rootmail" ? null : ownAccountForWorkspace(workspace);
}

/** The account key a connection's clients carry, without opening anything when it is stored. */
export function accountKeyOf(conn: Connection): string | null {
  return conn.accountKey ?? openOwnAccount(conn)?.key ?? null;
}

async function noteMissingPermission(conn: Connection, permission: string): Promise<void> {
  const next = [...new Set([...(conn.missingPermissions ?? []), permission])];
  conn.missingPermissions = next;
  await db.update(orgSendingProviders).set({ missingPermissions: next, updatedAt: new Date() }).where(eq(orgSendingProviders.id, conn.id));
}

// --- Setting one client up ---------------------------------------------------

export interface ClientSetup {
  client: SubTenant;
  /** The provider accepts mail from this client's domain. */
  ready: boolean;
  /** Why not, or what is still missing, in words for the platform. */
  note: string | null;
}

/** Never reopen a client a person or the numbers stopped. */
function nextStatus(st: SubTenant, ready: boolean): SubTenant["status"] {
  if (st.reputationState === "paused") return "disabled";
  return ready ? "verified" : st.status === "failed" ? "failed" : "pending_verification";
}

/**
 * Put a client's domain in the platform's account and, once it is accepted
 * there, give the client its own SES tenant. Safe to repeat: whatever exists is
 * kept, so this is also how "check again" and the sweep work.
 *
 * Throws only for a failure worth showing (the provider said no to the domain).
 * A tenant that couldn't be made never costs the client its mail: it sends
 * without one, and the missing permission is recorded for the settings page.
 */
export async function setUpClient(account: OwnAccount, st: SubTenant, opts: { recheck?: boolean } = {}): Promise<ClientSetup> {
  const now = new Date();
  const save = async (set: Partial<typeof subTenants.$inferInsert>): Promise<SubTenant> => {
    const [row] = await db.update(subTenants).set({ ...set, updatedAt: new Date() }).where(eq(subTenants.id, st.id)).returning();
    return row ?? st;
  };
  const moved = st.identityAccount !== account.key;
  const forget = moved ? { sesTenantName: null, sesTenantArn: null, sesTenantIdentities: null, providerDns: null, sesDkimTokens: null } : {};
  const seen = (ready: boolean) => ({
    ...forget,
    identityAccount: account.key,
    status: nextStatus(st, ready),
    lastCheckedAt: now,
    ...(ready ? { verifiedAt: moved || !st.verifiedAt ? now : st.verifiedAt, dnsFailingSince: null, dnsDriftDetail: null } : {}),
  });

  if (account.kind === "smtp") {
    // No provider to ask: ownership is proved by our own record, which the
    // verify route looks up. Here the client is only placed in the account.
    return { client: moved ? await save({ ...seen(false), verifiedAt: null }) : st, ready: !moved && st.status === "verified", note: null };
  }

  if (account.kind === "mailgun") {
    const domain = await mailgunDomain(account, st.sendingDomain, opts.recheck === true);
    const client = await save({ ...seen(domain.active), providerDns: domain.records, sesDkimTokens: null, sesIdentityStatus: null });
    return { client, ready: domain.active, note: domain.note };
  }

  let domain;
  try {
    domain = await ensureOwnDomain(account.ses, st.sendingDomain);
  } catch (e) {
    const permission = missingPermission(e, "ses:CreateEmailIdentity");
    if (permission) {
      await noteMissingPermission(account.conn, permission);
      throw new ClientSetupError(`Your AWS account doesn't let Rootmail add ${st.sendingDomain}: it's missing ${permission}. Add the permission under Settings, Sending, then check again.`);
    }
    throw new ClientSetupError(`Amazon didn't accept ${st.sendingDomain}: ${(e as Error).message}`);
  }
  let client = await save({ ...seen(domain.verified), sesDkimTokens: domain.tokens, sesIdentityStatus: domain.dkim, providerDns: null });
  if (!domain.verified) {
    return { client, ready: false, note: `Amazon hasn't seen ${st.sendingDomain}'s three DKIM records yet.` };
  }
  client = await ensureClientTenant(account, client);
  return { client, ready: true, note: null };
}

export class ClientSetupError extends Error {}

/** Give a verified client its SES tenant, if the account allows it and has an event set to use. */
export async function ensureClientTenant(account: Extract<OwnAccount, { kind: "ses" }>, st: SubTenant): Promise<SubTenant> {
  const set = account.conn.configurationSet;
  if (!set || (st.sesTenantArn && st.identityAccount === account.key)) return st;
  try {
    const tenant = await ensureOwnTenant(account.ses, {
      name: sesTenantName(st.id),
      region: account.region,
      accountId: account.accountId,
      identities: [st.sendingDomain],
      configurationSet: set,
    });
    const [row] = await db
      .update(subTenants)
      .set({ sesTenantName: tenant.name, sesTenantArn: tenant.arn, sesTenantIdentities: [st.sendingDomain], updatedAt: new Date() })
      .where(eq(subTenants.id, st.id))
      .returning();
    return row ?? st;
  } catch (e) {
    const permission = missingPermission(e, "ses:CreateTenant");
    if (permission) await noteMissingPermission(account.conn, permission);
    else console.warn(`[own-account] no tenant for ${st.id} yet: ${String(e)}`);
    return st;
  }
}

/** Is a domain still good in its account? Null when the provider couldn't be asked. */
export async function ownDomainHealthy(account: OwnAccount, domain: string): Promise<{ ok: boolean; detail: string } | null> {
  if (account.kind === "smtp") return null;
  try {
    if (account.kind === "mailgun") {
      const d = await mailgunDomain(account, domain, false, false);
      return { ok: d.active, detail: `Mailgun no longer lists ${domain} as active.` };
    }
    const d = await readOwnDomain(account.ses, domain);
    if (!d) return { ok: false, detail: `${domain} is no longer in your Amazon account.` };
    return { ok: d.verified, detail: `Amazon can't find ${domain}'s DKIM records (it reports ${d.dkim.toLowerCase().replace(/_/g, " ")}).` };
  } catch {
    return null;
  }
}

// --- Mailgun -----------------------------------------------------------------

interface MailgunDomain {
  active: boolean;
  records: ProviderDnsRecord[];
  note: string | null;
}

interface MailgunDomainBody {
  domain?: { state?: string };
  sending_dns_records?: { record_type?: string; name?: string; value?: string }[];
}

/** What Mailgun tells us about a message. The same things Amazon does. */
const MAILGUN_EVENTS = ["delivered", "permanent_fail", "complained", "unsubscribed", "opened", "clicked"] as const;
/** Without these a list rots unseen, so a domain missing one isn't reporting. */
const MAILGUN_REQUIRED: readonly string[] = ["delivered", "permanent_fail", "complained"];

/**
 * Have a Mailgun domain report to us. Addresses the platform already listens on
 * stay: Mailgun takes three per event, so ours is added beside them. False when
 * it couldn't be, and then the page shows the address to add by hand.
 */
export async function reportMailgunEvents(account: Extract<OwnAccount, { kind: "mailgun" }>, domain: string): Promise<boolean> {
  if (!account.conn.webhookToken) return false;
  const ours = byoWebhookUrl(env.BYO_WEBHOOK_BASE_URL || env.PUBLIC_API_URL, account.conn.webhookToken, "mailgun");
  const headers = { authorization: `Basic ${Buffer.from(`api:${account.apiKey}`).toString("base64")}` };
  const at = `${account.base}/v3/domains/${encodeURIComponent(domain)}/webhooks`;
  const send = (method: string, url: string, fields: [string, string][]) => {
    const form = new FormData();
    for (const [k, v] of fields) form.append(k, v);
    return fetch(url, { method, headers, body: form, signal: AbortSignal.timeout(15_000) });
  };
  const listed = await fetch(at, { headers, signal: AbortSignal.timeout(15_000) });
  if (!listed.ok) return false;
  const now = ((await listed.json()) as { webhooks?: Record<string, { urls?: string[]; url?: string } | null> }).webhooks ?? {};
  let reporting = true;
  for (const id of MAILGUN_EVENTS) {
    const hook = now[id];
    const urls = hook?.urls ?? (hook?.url ? [hook.url] : []);
    if (urls.includes(ours)) continue;
    const res = urls.length === 0
      ? await send("POST", at, [["id", id], ["url", ours]])
      : urls.length < 3
        ? await send("PUT", `${at}/${id}`, [...urls, ours].map((u) => ["url", u]))
        : null;
    if (!res?.ok && MAILGUN_REQUIRED.includes(id)) reporting = false;
  }
  return reporting;
}

/** The key Mailgun signs its events with. Null when this API key may not read it. */
export async function mailgunSigningKey(apiKey: string, region: string): Promise<string | null> {
  try {
    const res = await fetch(`${mailgunBase(region)}/v5/accounts/http_signing_key`, {
      headers: { authorization: `Basic ${Buffer.from(`api:${apiKey}`).toString("base64")}` },
      signal: AbortSignal.timeout(15_000),
    });
    const key = res.ok ? ((await res.json()) as { http_signing_key?: string }).http_signing_key : null;
    return str(key) ? key : null;
  } catch {
    return null;
  }
}

/** Another domain of the platform's own, asked about when it is first sent from. */
export async function addMailgunDomain(account: Extract<OwnAccount, { kind: "mailgun" }>, domain: string): Promise<boolean> {
  const { active } = await mailgunDomain(account, domain, false, false);
  // One that can't report back would hide its bounces, so it isn't offered.
  return active && (await reportMailgunEvents(account, domain));
}

async function mailgunDomain(
  account: Extract<OwnAccount, { kind: "mailgun" }>,
  domain: string,
  recheck: boolean,
  create = true,
): Promise<MailgunDomain> {
  const headers = { authorization: `Basic ${Buffer.from(`api:${account.apiKey}`).toString("base64")}` };
  const call = (method: string, path: string, form?: Record<string, string>) =>
    fetch(`${account.base}${path}`, {
      method,
      headers,
      ...(form ? { body: new URLSearchParams(form) } : {}),
      signal: AbortSignal.timeout(15_000),
    });
  const at = `/v4/domains/${encodeURIComponent(domain)}`;
  let res = await call("GET", at);
  if (res.status === 404 && create) {
    res = await call("POST", "/v4/domains", { name: domain });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      throw new ClientSetupError(`Mailgun didn't accept ${domain}: ${body.message ?? `it answered ${res.status}`}`);
    }
  } else if (res.status === 401 || res.status === 403) {
    throw new ClientSetupError("Mailgun rejected the saved API key. Connect it again under Settings, Sending. A key that can only send can't add client domains.");
  } else if (!res.ok && res.status !== 404) {
    throw new ClientSetupError(`Mailgun answered ${res.status} for ${domain}. Try again shortly.`);
  }
  let body = res.status === 404 ? {} : ((await res.json()) as MailgunDomainBody);
  if (recheck && body.domain?.state !== "active") {
    const again = await call("PUT", `${at}/verify`);
    if (again.ok) body = (await again.json()) as MailgunDomainBody;
  }
  const active = body.domain?.state === "active";
  // Bounces and complaints only reach us through each domain's own webhooks.
  if (active && create) await reportMailgunEvents(account, domain).catch(() => false);
  return {
    active,
    records: (body.sending_dns_records ?? [])
      .filter((r) => r.name && r.value && /^(TXT|CNAME)$/i.test(r.record_type ?? ""))
      .map((r) => ({ type: r.record_type!.toUpperCase() as "TXT" | "CNAME", host: r.name!, value: r.value! })),
    note: active ? null : `Mailgun hasn't seen ${domain}'s records yet.`,
  };
}

// --- All of an organization's clients ------------------------------------------

/** Live clients that follow the connected account. One sent through Rootmail's setup stays where it is. */
const liveClientsOf = (organizationId: string) =>
  and(
    eq(subTenants.sendsThrough, "own"),
    inArray(
      subTenants.workspaceId,
      db.select({ id: workspaces.id }).from(workspaces).where(and(eq(workspaces.organizationId, organizationId), eq(workspaces.environment, "live"))),
    ),
  );

/**
 * The account behind the clients changed. Stop anyone whose domain isn't in the
 * new one, at once: their next message would be refused there, or worse, leave
 * from an account nobody chose. Setting them up again follows.
 */
export async function releaseClientsFromAccount(organizationId: string, key: string | null): Promise<number> {
  const elsewhere = key ? or(isNull(subTenants.identityAccount), ne(subTenants.identityAccount, key)) : isNotNull(subTenants.identityAccount);
  const rows = await db
    .update(subTenants)
    .set({
      status: sql`case when ${subTenants.status} = 'disabled' then ${subTenants.status} else 'pending_verification' end`,
      // Back on Rootmail's route the domain is set up there again when it is checked.
      ...(key ? {} : { identityAccount: null, sesDkimTokens: null, providerDns: null, sesTenantName: null, sesTenantArn: null, sesTenantIdentities: null }),
      updatedAt: new Date(),
    })
    .where(and(liveClientsOf(organizationId), elsewhere))
    .returning({ id: subTenants.id });
  return rows.length;
}

/**
 * Set up every client that isn't in the connected account yet, and give a
 * tenant to any that could have one and doesn't. One at a time: Amazon allows
 * about one management call a second.
 */
export async function syncOwnClients(account: OwnAccount, limit = 200): Promise<{ done: number; waiting: number }> {
  const needsTenant =
    account.kind === "ses" && account.conn.configurationSet && !account.conn.missingPermissions?.length
      ? and(eq(subTenants.status, "verified"), isNull(subTenants.sesTenantArn))
      : undefined;
  const rows = await db
    .select()
    .from(subTenants)
    .where(and(
      liveClientsOf(account.conn.organizationId),
      or(isNull(subTenants.identityAccount), ne(subTenants.identityAccount, account.key), needsTenant),
    ))
    .limit(limit);
  let done = 0;
  for (const st of rows) {
    try {
      if ((await setUpClient(account, st)).ready) done++;
    } catch (e) {
      console.warn(`[own-account] ${st.id} isn't set up in ${account.kind} yet: ${(e as Error).message}`);
      // A missing permission stops every client the same way; don't ask 200 times.
      if (account.conn.missingPermissions?.some((p) => /EmailIdentity/.test(p))) break;
    }
  }
  return { done, waiting: rows.length - done };
}

// --- Pauses made at Amazon -----------------------------------------------------

export interface PauseChange {
  client: SubTenant;
  /** The pause Amazon holds now, or null when it let the client go. */
  pause: TenantPause | null;
}

/** What a platform reads when Amazon, and not Rootmail, stopped a client. */
export function amazonPauseReason(pause: TenantPause): string {
  const said = pause.cause?.trim().replace(/\.$/, "");
  return pause.by === "amazon"
    ? `Amazon's team stopped this client${said ? ` and said: "${said}"` : ""}. They opened a case in your AWS Support Center, and sending starts again when they close it.`
    : `Your Amazon account stopped this client${said ? `: "${said}"` : " because of its bounces or complaints"}.`;
}

/** Compare what Amazon says with what we show, for every client that has a tenant. Changes nothing. */
export async function amazonPauseChanges(account: Extract<OwnAccount, { kind: "ses" }>): Promise<PauseChange[]> {
  const clients = await db
    .select()
    .from(subTenants)
    .where(and(liveClientsOf(account.conn.organizationId), eq(subTenants.identityAccount, account.key), isNotNull(subTenants.sesTenantArn)));
  if (!clients.length) return [];
  let paused: Map<string, TenantPause>;
  try {
    paused = await listPausedTenants(account.ses);
  } catch (e) {
    const permission = missingPermission(e, "ses:ListReputationEntities");
    if (!permission) throw e;
    await noteMissingPermission(account.conn, permission);
    return [];
  }
  const out: PauseChange[] = [];
  for (const client of clients) {
    const pause = paused.get(tenantKey(client.sesTenantArn!)) ?? null;
    const byAmazon = client.reputationSource === "amazon" || client.reputationSource === "amazon_policy";
    if (pause) {
      // A client we stopped is stopped at Amazon too; only Amazon's own team adds news to that.
      if (client.reputationState !== "paused" || (pause.by === "amazon" && client.reputationSource !== "amazon")) out.push({ client, pause });
    } else if (client.reputationState === "paused" && byAmazon) {
      out.push({ client, pause: null });
    }
  }
  return out;
}

/**
 * Carry a pause or a resume made in Rootmail over to the client's SES tenant, so
 * mail the platform sends for that client outside Rootmail stops and starts too.
 * False when it couldn't be: the stop in Rootmail stands either way.
 */
export async function setClientSendingAtAmazon(account: OwnAccount | null, st: SubTenant, on: boolean): Promise<boolean> {
  if (account?.kind !== "ses" || !st.sesTenantArn || st.identityAccount !== account.key) return false;
  try {
    await setTenantSending(account.ses, st.sesTenantArn, on);
    return true;
  } catch (e) {
    const permission = missingPermission(e, "ses:UpdateReputationEntityCustomerManagedStatus");
    if (permission) await noteMissingPermission(account.conn, permission);
    return false;
  }
}
