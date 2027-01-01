import { and, desc, eq, inArray, isNull, gte, sql} from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  auditEmailAuth,
  buildDnsRecords,
  clearThrottle,
  encryptSecret,
  enqueueWebhookEvent,
  env,
  Errors,
  generateDkimKeypair,
  isVerified,
  newId,
  providerOfAccount,
  randomToken,
  REPUTATION_THRESHOLDS,
  SENDS_THROUGH,
  verifyDnsRecords,
  nextDkimSelector,
} from "@rootmail/core";
import { auditEntries, db, messages, type SubTenant, subTenants, workspaces } from "@rootmail/db";
import {
  amazonPauseReason,
  ClientSetupError,
  ownAccountForClient,
  type OwnAccount,
  setClientSendingAtAmazon,
  setUpClient,
} from "@rootmail/db/own-account";
import { readTenantPause } from "@rootmail/core/own-ses";
import { authActor } from "../lib/dispatch";
import { ensureSendingDomainIdentity, sendingDomainIdentityStatus } from "../lib/ses-provisioning";
import { loadOrg } from "../lib/features";
import { assertRoomForClient } from "../lib/limits";
import { pageOf, pageQuery } from "../lib/paging";
import { requirePermission } from "../lib/permissions";
import { dnsInputFor, serializeSubTenant } from "../lib/serialize";
import { parse } from "../lib/validate";

const createBody = z.object({
  name: z.string().min(1),
  external_id: z.string().optional(),
  sending_domain: z
    .string()
    .min(3)
    .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, "Must be a valid domain like sunsetvillas.com"),
  inherits_templates_from: z.enum(["parent", "none"]).default("parent"),
  sends_through: z.enum(SENDS_THROUGH).optional(),
});

/** How far back repeat resumes are counted. */
const RESUME_WINDOW_DAYS = 30;
/** Resumes a customer may perform themselves inside that window. */
const MAX_SELF_RESUMES = 2;

/** Set a client up in the platform's account, turning a refusal into words instead of an error. */
async function setUpOwnClient(own: OwnAccount, st: SubTenant, opts: { recheck?: boolean } = {}) {
  try {
    return await setUpClient(own, st, opts);
  } catch (e) {
    if (e instanceof ClientSetupError) return { client: st, ready: false, note: e.message };
    throw e;
  }
}

async function getScopedSubTenant(req: FastifyRequest, id: string): Promise<SubTenant> {
  const [st] = await db
    .select()
    .from(subTenants)
    .where(and(eq(subTenants.id, id), eq(subTenants.workspaceId, req.auth.workspace.id)))
    .limit(1);
  if (!st) throw Errors.notFound(`Sub-tenant ${id} not found`);
  return st;
}

/**
 * Set a client's domain up in Rootmail's account. SES refuses a From whose domain
 * is not a verified identity, and this is what turns on Easy DKIM for THEIR
 * domain, so their mail is signed as them rather than as us.
 *
 * Best-effort: if SES can't be reached the client still exists and the verify
 * route tries again. Nothing to do where SES isn't the provider (local dev,
 * self-hosters on another one).
 */
async function registerWithRootmail(st: SubTenant): Promise<SubTenant> {
  if (env.MAIL_PROVIDER !== "ses") return st;
  const identity = await ensureSendingDomainIdentity(st.sendingDomain);
  if (!identity.ok) return st;
  const [row] = await db
    .update(subTenants)
    .set({ sesDkimTokens: identity.value.tokens, sesIdentityStatus: identity.value.status, updatedAt: new Date() })
    .where(eq(subTenants.id, st.id))
    .returning();
  return row ?? st;
}

export async function subTenantRoutes(app: FastifyInstance): Promise<void> {
  // --- Provision ----------------------------------------------------------
  app.post("/v1/sub-tenants", async (req, reply) => {
    await requirePermission(req, "domains.manage");
    const body = parse(createBody, req.body);
    const { workspace } = req.auth;
    const domain = body.sending_domain.toLowerCase();

    const [dupe] = await db
      .select({ id: subTenants.id })
      .from(subTenants)
      .where(and(eq(subTenants.workspaceId, workspace.id), eq(subTenants.sendingDomain, domain)))
      .limit(1);
    if (dupe) {
      throw Errors.conflict(`A sub-tenant for ${domain} already exists`, { sub_tenant_id: dupe.id });
    }

    // The Sandbox never counts, so trying things out never uses up a client.
    if (workspace.environment === "live") await assertRoomForClient(await loadOrg(req));

    const dkim = generateDkimKeypair(env.DKIM_SELECTOR);
    const id = newId("subTenant");

    const [row] = await db
      .insert(subTenants)
      .values({
        id,
        workspaceId: workspace.id,
        name: body.name,
        externalId: body.external_id ?? null,
        sendingDomain: domain,
        status: "pending_verification",
        inheritsTemplates: body.inherits_templates_from === "parent",
        sendsThrough: body.sends_through ?? "own",
        verificationToken: randomToken(),
        dkimSelector: dkim.selector,
        dkimPublicKey: dkim.dnsValue,
        // Encrypted at rest: a dump of this table would otherwise hand over every
        // tenant's signing key, and DKIM keys have no expiry. The worker decrypts
        // at send time. See packages/core/src/encryption.ts.
        dkimPrivateKey: encryptSecret(dkim.privateKeyPem),
      })
      .returning();

    // The platform connected its own account, so this client's domain belongs
    // there. If the account says no, the client is still created and "check
    // again" retries; the reason travels back with it.
    const own = await ownAccountForClient(workspace, row!);
    if (own) {
      const { client, note } = await setUpOwnClient(own, row!);
      return reply.status(201).send({ ...serializeSubTenant(client, { includeDns: true }), setup_note: note });
    }

    return reply.status(201).send(serializeSubTenant(await registerWithRootmail(row!), { includeDns: true }));
  });

  // --- List ---------------------------------------------------------------
  app.get("/v1/sub-tenants", async (req) => {
    const q = parse(pageQuery, req.query);
    const { rows, ...page } = await pageOf(q, { at: subTenants.createdAt, id: subTenants.id }, (p) =>
      db
        .select()
        .from(subTenants)
        .where(and(eq(subTenants.workspaceId, req.auth.workspace.id), p.after))
        .orderBy(...p.order)
        .limit(p.take),
    );
    return { object: "list", data: rows.map((r) => serializeSubTenant(r)), ...page };
  });

  // --- Retrieve (with DNS instructions) -----------------------------------
  app.get("/v1/sub-tenants/:id", async (req) => {
    const { id } = req.params as { id: string };
    return serializeSubTenant(await getScopedSubTenant(req, id), { includeDns: true });
  });

  // --- Email-authentication posture (SPF / DKIM / DMARC / BIMI) -----------
  app.get("/v1/sub-tenants/:id/auth", async (req) => {
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);
    const report = await auditEmailAuth(dnsInputFor(st));
    return { object: "email_auth", sub_tenant_id: st.id, ...report };
  });

  // --- Rename / retag -----------------------------------------------------
  // Client domains were create-and-read only: every other collection in the API
  // (campaigns, contacts, lists, sequences, templates, senders, webhooks, roles)
  // can be edited and removed, so an agency could add a client and then never
  // correct a typo in their name or take them off the account. The sending
  // DOMAIN itself stays immutable — it's what the DKIM key and every verified
  // DNS record are bound to; changing it would silently invalidate them, so
  // that case is "remove it and add the right one".
  app.patch("/v1/sub-tenants/:id", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);
    const body = parse(
      z.object({
        name: z.string().min(1).max(120).optional(),
        external_id: z.string().max(120).nullable().optional(),
        inherits_templates: z.boolean().optional(),
        active_on_plan: z.boolean().optional(),
        sends_through: z.enum(SENDS_THROUGH).optional(),
      }),
      req.body,
    );
    const moving = body.sends_through !== undefined && body.sends_through !== st.sendsThrough;
    // A pause belongs to the mail that earned it. Changing setup is not a way out of one.
    if (moving && st.reputationState === "paused") {
      throw Errors.badRequest(`${st.name} is paused. Resume it first, then change how it sends.`);
    }
    // Which clients fill the plan is the owner's choice. A client that isn't one
    // of them keeps its domain, people and history, and can't send.
    if (body.active_on_plan && st.planPausedAt) await assertRoomForClient(await loadOrg(req));

    const [updated] = await db
      .update(subTenants)
      .set({
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.external_id !== undefined ? { externalId: body.external_id } : {}),
        ...(body.inherits_templates !== undefined
          ? { inheritsTemplates: body.inherits_templates }
          : {}),
        ...(body.active_on_plan === undefined || body.active_on_plan === (st.planPausedAt === null)
          ? {}
          : { planPausedAt: body.active_on_plan ? null : new Date() }),
        ...(moving ? { sendsThrough: body.sends_through } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subTenants.id, st.id))
      .returning();
    if (!moving) return serializeSubTenant(updated, { includeDns: true });

    // The domain is proved separately in each account, so it starts again in the
    // new one. With no account connected both answers mean Rootmail's setup.
    const own = await ownAccountForClient(req.auth.workspace, updated!);
    if (own) {
      const { client, note } = await setUpOwnClient(own, updated!);
      return { ...serializeSubTenant(client, { includeDns: true }), setup_note: note };
    }
    if (!st.identityAccount) return serializeSubTenant(updated, { includeDns: true });
    const [placed] = await db
      .update(subTenants)
      .set({
        status: "pending_verification",
        verifiedAt: null,
        identityAccount: null,
        providerDns: null,
        sesDkimTokens: null,
        sesIdentityStatus: null,
        sesTenantName: null,
        sesTenantArn: null,
        sesTenantIdentities: null,
      })
      .where(eq(subTenants.id, st.id))
      .returning();
    return serializeSubTenant(await registerWithRootmail(placed!), { includeDns: true });
  });

  // --- Remove -------------------------------------------------------------
  app.delete("/v1/sub-tenants/:id", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);

    // A paused client cannot be deleted out of its pause. Without this, delete +
    // re-create is a one-call reset of a restriction a person deliberately
    // applied — the cheapest possible way around the enforcement loop. A pause
    // the platform made itself restricts nobody but its own client.
    if (st.reputationState === "paused" && st.reputationSource !== "person") {
      throw Errors.badRequest(
        `${st.name} is paused for its sending reputation and can't be removed while it is. Resume it first if you intend to keep sending for them, or contact support if you believe the pause is wrong.`,
      );
    }

    // Their mail stays, without them to point at. Say whose it was, or from here
    // on their bounces would read as the platform's own.
    await db
      .update(messages)
      .set({ metadata: sql`${messages.metadata} || ${JSON.stringify({ removed_client: st.sendingDomain })}::jsonb` })
      .where(and(eq(messages.workspaceId, st.workspaceId), eq(messages.subTenantId, st.id)));
    await db.delete(subTenants).where(eq(subTenants.id, st.id));
    // What is in the platform's own account is the platform's: it may send from
    // that domain in other ways, so nothing there is removed.
    return {
      object: "sub_tenant",
      id: st.id,
      deleted: true,
      ...(st.identityAccount && providerOfAccount(st.identityAccount) !== "smtp"
        ? { note: `${st.sendingDomain} is still set up in your own ${providerOfAccount(st.identityAccount) === "ses" ? "Amazon" : "Mailgun"} account. Remove it there if you don't need it.` }
        : {}),
    };
  });

  // --- Verify domain ------------------------------------------------------
  app.post("/v1/sub-tenants/:id/verify", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);

    const own = await ownAccountForClient(req.auth.workspace, st);
    if (own) {
      let { client, ready, note } = await setUpOwnClient(own, st, { recheck: true });
      const records = buildDnsRecords(dnsInputFor(client));
      const checks = records.length ? await verifyDnsRecords(records) : [];
      if (own.kind === "smtp") {
        // No provider to ask, so our own record decides.
        ready = isVerified(checks);
        const now = new Date();
        [client] = (await db
          .update(subTenants)
          .set({
            status: client.reputationState === "paused" ? "disabled" : ready ? "verified" : "failed",
            lastCheckedAt: now,
            verifiedAt: ready ? now : client.verifiedAt,
            updatedAt: now,
          })
          .where(eq(subTenants.id, client.id))
          .returning()) as [SubTenant];
      }
      return { ...serializeSubTenant(client, { includeDns: true }), verified: ready, checks, setup_note: note };
    }

    const records = buildDnsRecords({
      domain: st.sendingDomain,
      verificationToken: st.verificationToken,
      dkimSelector: st.dkimSelector,
      dkimValue: st.dkimPublicKey,
      // Checked but NOT required, so pressing "verify" during a rotation reports
      // on the new record without letting its absence mark the domain failed.
      pendingDkimSelector: st.nextDkimSelector,
      pendingDkimValue: st.nextDkimPublicKey,
      sesDkimTokens: st.sesDkimTokens,
    });
    // Retry identity registration if creation could not reach SES.
    if (!st.sesDkimTokens?.length) {
      const identity = await ensureSendingDomainIdentity(st.sendingDomain);
      if (identity.ok) {
        await db
          .update(subTenants)
          .set({ sesDkimTokens: identity.value.tokens, sesIdentityStatus: identity.value.status })
          .where(eq(subTenants.id, st.id));
        st.sesDkimTokens = identity.value.tokens;
      }
    }

    const checks = await verifyDnsRecords(records);

    // SES is the authority on whether this domain can actually send, not our own
    // DNS lookup. The CNAMEs can resolve while SES has not yet noticed, and a
    // domain we called "verified" that SES will refuse is the worst of both.
    const sesStatus = await sendingDomainIdentityStatus(st.sendingDomain);
    if (sesStatus) {
      await db
        .update(subTenants)
        .set({ sesIdentityStatus: sesStatus.dkim })
        .where(eq(subTenants.id, st.id));
    }
    // SES is the authority ONLY when SES is the thing that will send. In mock
    // verification mode (local, demo, CI) there is no identity to ask about, and
    // a self-hoster on another provider has none either — requiring one there
    // makes verification impossible rather than strict, which is what this got
    // wrong first time: CI failed at "sub-tenant verified" with no SES account.
    const sesRequired = env.MAIL_PROVIDER === "ses" && env.DNS_VERIFY_MODE === "live";
    const verified = isVerified(checks) && (!sesRequired || (sesStatus?.sendingEnabled ?? false));

    // A reputation pause outranks DNS. Without this, re-running verification on a
    // paused client would flip `status` back to "verified" and quietly reopen the
    // send path — a pause anyone can clear by pressing the button next to it.
    const paused = st.reputationState === "paused";

    const [updated] = await db
      .update(subTenants)
      .set({
        status: paused ? "disabled" : verified ? "verified" : "failed",
        lastCheckedAt: new Date(),
        verifiedAt: verified ? new Date() : st.verifiedAt,
        updatedAt: new Date(),
      })
      .where(eq(subTenants.id, st.id))
      .returning();

    return { ...serializeSubTenant(updated, { includeDns: true }), verified, checks };
  });

  // --- Rotate the DKIM signing key ----------------------------------------
  // Dual-selector overlap. This generates the NEW key and hands back its record;
  // it does NOT switch anything over. We keep signing with the current key until
  // the new record actually resolves — cutting over first would fail
  // authentication on every message sent in the gap, which is the outage
  // rotation exists to prevent. The sweep promotes it once DNS agrees.
  app.post("/v1/sub-tenants/:id/dkim/rotate", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);

    if (st.identityAccount) {
      throw Errors.badRequest(
        `${st.sendingDomain} is signed by your own provider, which looks after its key. There's nothing to rotate here.`,
      );
    }
    if (st.nextDkimSelector) {
      throw Errors.badRequest(
        `A key rotation is already in progress for ${st.sendingDomain}. Publish the record for "${st.nextDkimSelector}" and it completes on its own, usually within the hour.`,
      );
    }
    // A key that has never signed anything is not worth rotating, and rotating a
    // tenant mid-setup would hand them two records to add instead of one.
    if (!st.verifiedAt) {
      throw Errors.badRequest(
        "This client's domain hasn't been verified yet, so there is no signing key in use to rotate.",
      );
    }

    const selector = nextDkimSelector(st.dkimSelector, new Date());
    const keypair = generateDkimKeypair(selector);

    const [updated] = await db
      .update(subTenants)
      .set({
        nextDkimSelector: selector,
        nextDkimPublicKey: keypair.dnsValue,
        nextDkimPrivateKey: encryptSecret(keypair.privateKeyPem),
        dkimRotationStartedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(subTenants.id, st.id))
      .returning();

    await db.insert(auditEntries).values({
      id: newId("audit"),
      workspaceId: st.workspaceId,
      subTenantId: st.id,
      messageId: null,
      event: "dkim_rotation_started",
      actor: authActor(req.auth).actor,
      actorId: authActor(req.auth).actorId,
      metadata: { from_selector: st.dkimSelector, to_selector: selector },
    });

    return {
      ...serializeSubTenant(updated, { includeDns: true }),
      rotation_started: true,
      // The one record they must add. Named separately from `dns_records` so an
      // integration does not have to diff two lists to find what changed.
      publish: {
        type: "TXT",
        host: `${selector}._domainkey.${st.sendingDomain}`,
        value: keypair.dnsValue,
        note: "Add this alongside your existing signing record. Do not remove the old one yet.",
      },
    };
  });

  // --- Cancel a rotation in progress --------------------------------------
  app.post("/v1/sub-tenants/:id/dkim/rotate/cancel", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);
    if (!st.nextDkimSelector) throw Errors.badRequest("No key rotation is in progress.");

    const [updated] = await db
      .update(subTenants)
      .set({
        nextDkimSelector: null,
        nextDkimPublicKey: null,
        nextDkimPrivateKey: null,
        dkimRotationStartedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(subTenants.id, st.id))
      .returning();

    await db.insert(auditEntries).values({
      id: newId("audit"),
      workspaceId: st.workspaceId,
      subTenantId: st.id,
      messageId: null,
      event: "dkim_rotation_cancelled",
      actor: authActor(req.auth).actor,
      actorId: authActor(req.auth).actorId,
      metadata: { abandoned_selector: st.nextDkimSelector },
    });

    // Nothing was ever switched over, so cancelling cannot break a send. The
    // pending record they may already have published is simply unused.
    return { ...serializeSubTenant(updated, { includeDns: true }), rotation_cancelled: true };
  });

  // --- Reputation history -------------------------------------------------
  // Every warn / throttle / pause / resume this client has been through, with the
  // numbers that caused each one. A pause the operator cannot explain to their own
  // customer is a support ticket they cannot answer.
  app.get("/v1/sub-tenants/:id/reputation", async (req) => {
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);
    const trail = await db
      .select()
      .from(auditEntries)
      .where(and(eq(auditEntries.subTenantId, st.id), isNull(auditEntries.messageId)))
      .orderBy(desc(auditEntries.occurredAt))
      .limit(100);

    return {
      object: "reputation",
      sub_tenant_id: st.id,
      state: st.reputationState,
      score: st.reputationScore,
      reason: st.reputationReason,
      metrics: st.reputationMetrics,
      checked_at: st.reputationCheckedAt,
      changed_at: st.reputationChangedAt,
      resumed_at: st.reputationResumedAt,
      thresholds: REPUTATION_THRESHOLDS,
      history: trail.map((a) => ({
        event: a.event,
        occurred_at: a.occurredAt,
        actor: a.actor,
        ...a.metadata,
      })),
    };
  });

  // --- Pause a client by hand -----------------------------------------------
  // The numbers pause a client on their own. This is for what numbers can't see:
  // an unpaid invoice, a list someone is worried about, a customer who left.
  app.post("/v1/sub-tenants/:id/pause", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);
    const { reason } = parse(z.object({ reason: z.string().trim().min(1).max(300).optional() }), req.body ?? {});
    if (st.reputationState === "paused") throw Errors.badRequest(`"${st.name}" is already paused.`);

    const now = new Date();
    const why = reason ?? "Paused by your team.";
    const [updated] = await db
      .update(subTenants)
      .set({
        reputationState: "paused",
        reputationSource: "person",
        reputationReason: why,
        reputationChangedAt: now,
        status: "disabled",
        updatedAt: now,
      })
      .where(eq(subTenants.id, st.id))
      .returning();
    await clearThrottle(st.id).catch(() => {});

    const own = await ownAccountForClient(req.auth.workspace, st);
    const atAmazon = await setClientSendingAtAmazon(own, st, false);

    const { actor, actorId } = authActor(req.auth);
    await db.insert(auditEntries).values({
      id: newId("audit"),
      workspaceId: st.workspaceId,
      subTenantId: st.id,
      messageId: null,
      event: "tenant_paused",
      actor,
      actorId,
      metadata: { from_state: st.reputationState, to_state: "paused", reason: why, source: "person", at_amazon: atAmazon },
    });
    void enqueueWebhookEvent({
      workspaceId: st.workspaceId,
      subTenantId: st.id,
      event: "tenant.paused",
      data: {
        sub_tenant_id: st.id,
        sending_domain: st.sendingDomain,
        state: "paused",
        previous_state: st.reputationState,
        reason: why,
        source: "person",
        occurred_at: now.toISOString(),
      },
    });
    return serializeSubTenant(updated!, { includeDns: true });
  });

  // --- Resume a paused client ---------------------------------------------
  // The ladder out of the trap door. A pause with no documented way back is worse
  // than no pause at all: the operator's customer is dead in the water and the
  // only fix is a support ticket.
  app.post("/v1/sub-tenants/:id/resume", async (req) => {
    await requirePermission(req, "domains.manage");
    const { id } = req.params as { id: string };
    const st = await getScopedSubTenant(req, id);

    if (st.reputationState !== "paused") {
      throw Errors.badRequest(`"${st.name}" isn't paused (reputation state: ${st.reputationState}).`);
    }

    // Resume was unlimited, and resuming resets the judging window — so pause →
    // resume → pause was a loop the customer could run forever, buying a full
    // sweep interval of unrestricted sending each time for the price of one API
    // call. The pause was sticky against the machine but not against the person
    // causing the harm.
    //
    // Two resumes is a fair reading of "they fixed it and it went wrong again".
    // A third inside a month is a pattern, and a pattern needs a human who does
    // not work for the sender.
    //
    // A pause a person made is theirs to lift, as often as they like.
    const own = await ownAccountForClient(req.auth.workspace, st);
    if (st.reputationSource === "amazon" && own?.kind === "ses" && st.sesTenantArn) {
      const still = await readTenantPause(own.ses, st.sesTenantArn).catch(() => null);
      if (still?.by === "amazon") throw Errors.badRequest(amazonPauseReason(still));
    }
    const since = new Date(Date.now() - RESUME_WINDOW_DAYS * 86_400_000);
    const [{ n: recentResumes } = { n: 0 }] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(auditEntries)
      .where(
        and(
          eq(auditEntries.subTenantId, st.id),
          eq(auditEntries.event, "tenant_resumed"),
          sql`coalesce(${auditEntries.metadata}->>'source', 'rootmail') <> 'person'`,
          gte(auditEntries.occurredAt, since),
        ),
      );
    if (st.reputationSource !== "person" && recentResumes >= MAX_SELF_RESUMES) {
      throw Errors.badRequest(
        `${st.name} has been resumed ${recentResumes} times in the last ${RESUME_WINDOW_DAYS} days and has been paused again each time. We can't keep clearing it from here. The list itself needs fixing. Contact support and we'll go through the numbers with you.`,
      );
    }

    // Amazon first: saying "resumed" while Amazon still refuses every message
    // would be a lie the next send finds out.
    const placed = st.identityAccount === (own?.key ?? null);
    if (own && st.sesTenantArn && placed && !(await setClientSendingAtAmazon(own, st, true))) {
      throw Errors.badRequest(
        `Amazon didn't let us start ${st.name} again. Check that your AWS account allows ses:UpdateReputationEntityCustomerManagedStatus, or resume the tenant "${st.sesTenantName}" in the SES console.`,
      );
    }

    const now = new Date();
    const [updated] = await db
      .update(subTenants)
      .set({
        reputationState: "ok",
        reputationSource: null,
        reputationReason: null,
        reputationChangedAt: now,
        // The sweep judges a resumed tenant only on mail sent after this moment —
        // otherwise the same trailing window that paused them re-pauses them
        // within fifteen minutes and the resume button does nothing.
        reputationResumedAt: now,
        // Back to where it was. A domain that was never verified, or that lives in
        // an account no longer connected, still has to be.
        status: st.verifiedAt && placed ? "verified" : "pending_verification",
        updatedAt: now,
      })
      .where(eq(subTenants.id, st.id))
      .returning();

    // The throttle meter is keyed per tenant and would otherwise still be metering
    // a client we just let back in.
    await clearThrottle(st.id).catch(() => {});

    await db.insert(auditEntries).values({
      id: newId("audit"),
      workspaceId: st.workspaceId,
      subTenantId: st.id,
      messageId: null,
      event: "tenant_resumed",
      actor: req.auth.user ? "user" : "api_key",
      actorId: req.auth.user?.id ?? req.auth.apiKey?.id ?? null,
      metadata: {
        from_state: "paused",
        to_state: "ok",
        reason: "Resumed by the parent workspace.",
        source: st.reputationSource ?? "rootmail",
        previous_reason: st.reputationReason,
        previous_metrics: st.reputationMetrics,
      },
    });

    void enqueueWebhookEvent({
      workspaceId: st.workspaceId,
      subTenantId: st.id,
      event: "tenant.resumed",
      data: {
        sub_tenant_id: st.id,
        sending_domain: st.sendingDomain,
        state: "ok",
        previous_state: "paused",
        occurred_at: now.toISOString(),
      },
    });

    return serializeSubTenant(updated, { includeDns: true });
  });
}
