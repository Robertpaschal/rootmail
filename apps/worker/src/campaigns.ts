import { eq, inArray } from "drizzle-orm";
import { CAMPAIGN_CANCEL_CHECK_EVERY, type CampaignJob, contactVariables, env } from "@rootmail/core";
import { audienceMembers, campaignOverrides, campaigns, contacts, db, defaultFromFor, entitlementsForId, lists, releaseSends, reserveSends, roomAt, savedSenderName, sendsThrough, subTenants, templates, workspaces, workspaceSenderName, type Template, usageForOrg } from "@rootmail/db";
import { automationSend } from "./send";

/** Fan a campaign out to every contact on its list, metered + suppression-aware.
 * Honors the campaign's segment tag (only matching members receive it) and its
 * tag-targeted A/B variants (first matching variant wins; else the base message).
 *
 * Returns a time when it has to wait until then: Rootmail's setup has no room
 * for all of it right now, and a campaign is never half sent. */
export async function processCampaignSend(data: CampaignJob): Promise<Date | void> {
  const [c] = await db.select().from(campaigns).where(eq(campaigns.id, data.campaignId)).limit(1);
  if (!c || c.status === "sent" || !c.listId || !c.templateId) return;

  // A campaign cancelled before its job started must not run at all — and the
  // status write below would otherwise flip it straight back to "sending",
  // erasing the cancellation. This is the window between pressing send and the
  // worker picking the job up, which is exactly when someone realises.
  if (c.status === "cancelled") {
    console.log(`[campaign] ${c.id} was cancelled before it started — not sending`);
    return;
  }

  // Moved to a later time after this job was queued. Its own job will run it.
  if (c.status === "scheduled" && c.scheduledAt && c.scheduledAt.getTime() > Date.now() + 5_000) return;

  await db.update(campaigns).set({ status: "sending", updatedAt: new Date() }).where(eq(campaigns.id, c.id));

  const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, c.workspaceId)).limit(1);
  const [tpl] = await db.select().from(templates).where(eq(templates.id, c.templateId)).limit(1);
  const [list] = await db.select().from(lists).where(eq(lists.id, c.listId)).limit(1);
  if (!ws || !tpl) {
    await db.update(campaigns).set({ status: "sent", sentAt: new Date() }).where(eq(campaigns.id, c.id));
    return;
  }

  // Variant templates, keyed by id — invalid/foreign refs simply fall back to base.
  const variants = (c.variants ?? []).filter((v) => v.tag && v.template_id);
  const variantTemplates = new Map<string, Template>();
  if (variants.length > 0) {
    const rows = await db
      .select()
      .from(templates)
      .where(inArray(templates.id, [...new Set(variants.map((v) => v.template_id))]));
    for (const t of rows) if (t.workspaceId === c.workspaceId) variantTemplates.set(t.id, t);
  }

  let fromEmail = c.fromEmail ?? `no-reply@${env.ROOTMAIL_DOMAIN}`;
  let fromName: string | null = (c.fromEmail && (await savedSenderName(ws.organizationId, c.fromEmail))) || (await workspaceSenderName(ws));
  if (c.subTenantId) {
    const [st] = await db.select().from(subTenants).where(eq(subTenants.id, c.subTenantId)).limit(1);
    if (st) {
      if (!c.fromEmail) fromEmail = `no-reply@${st.sendingDomain}`;
      fromName = st.name;
    }
  } else if (!c.fromEmail) {
    // No address named + not a client-domain send → use the org's own verified
    // sender if it set one up (default first, else earliest verified), so campaigns
    // go out from the customer's address, not rootmail's no-reply.
    const own = await defaultFromFor(ws.organizationId);
    if (own) {
      fromEmail = own.email;
      fromName = own.displayName ?? fromName;
    }
  }

  // audienceMembers, not a join: an audience can be a RULE ("everyone on Free
  // with no verified domain") rather than a membership, and a rule holds no
  // list_contacts rows. Joining would have returned nobody and reported the
  // campaign a success — sending to an empty audience looks identical to
  // sending well. One resolver so this can't be got wrong per call site.
  const all = await audienceMembers({
    id: list.id,
    workspaceId: list.workspaceId,
    subTenantId: list.subTenantId,
    filter: list.filter,
  });

  // Segmented campaigns only reach members carrying the tag.
  const members = c.segmentTag ? all.filter((m) => (m.tags ?? []).includes(c.segmentTag!)) : all;

  // Someone read this person's copy in the pre-flight and changed it. Their
  // edit wins over the template AND over any A/B variant — it is, by
  // definition, the version chosen for that recipient.
  const overrides = new Map(
    (await db.select().from(campaignOverrides).where(eq(campaignOverrides.campaignId, c.id))).map((o) => [
      o.email,
      o,
    ]),
  );

  // Room was checked when someone pressed send. For Rootmail's setup that isn't
  // enough: a campaign can be set for next week, and everyone shares what the
  // setup takes. So the whole of it is counted here first, or it waits.
  const live = ws.environment !== "test";
  const through = live ? await sendsThrough(ws.organizationId, fromEmail, c.subTenantId) : null;
  const account = through === "rootmail" ? await entitlementsForId(ws.organizationId) : null;
  const held = account !== null && account.entitlements.rootmailShared !== null;
  if (held && members.length > 0) {
    const e = account.entitlements;
    const full = await reserveSends(ws.organizationId, e, "marketing", members.length, "rootmail");
    if (full) {
      const most = Math.min(e.rootmailPerDay ?? Infinity, e.rootmailShared ?? Infinity);
      // The audience grew past what a whole day takes: no later time helps. Back
      // to a draft, where pressing send says so.
      const at = members.length > most ? null : roomAt(full, e, await usageForOrg(ws.organizationId), members.length);
      await db.update(campaigns).set({ status: at ? "scheduled" : "draft", scheduledAt: at, updatedAt: new Date() }).where(eq(campaigns.id, c.id));
      console.warn(`[campaign] ${c.id} ${at ? `waits until ${at.toISOString()}` : "went back to a draft"}: ${full}`);
      return at ?? undefined;
    }
  }

  let sent = 0;
  let suppressed = 0;
  let failed = 0;
  let cancelled = false;
  for (const [idx, m] of members.entries()) {
    // Re-read the campaign periodically so a cancellation can actually land.
    // Without this the whole audience is committed the moment the job starts:
    // a mistake sent to fifty thousand people had no stopping point, for staff
    // or for the customer who spotted it ten seconds later.
    if (idx > 0 && idx % CAMPAIGN_CANCEL_CHECK_EVERY === 0) {
      const [fresh] = await db
        .select({ status: campaigns.status })
        .from(campaigns)
        .where(eq(campaigns.id, c.id))
        .limit(1);
      if (fresh?.status === "cancelled") {
        cancelled = true;
        console.log(`[campaign] ${c.id} cancelled after ${sent} sends — stopping`);
        break;
      }
    }
    // A/B by tags: the first variant whose tag this member carries wins.
    const hit = variants.find((v) => (m.tags ?? []).includes(v.tag));
    const vTpl = hit ? variantTemplates.get(hit.template_id) : undefined;
    const useTpl = vTpl ?? tpl;
    const ov = overrides.get(m.email.toLowerCase());
    const useSubject = ov?.subject ?? (vTpl ? (hit?.subject ?? vTpl.subject) : (c.subject ?? tpl.subject));
    const useHtml = ov?.html ?? useTpl.html;
    // An edited copy carries no separate plain-text part — let it be derived.
    const useText = ov?.html ? null : useTpl.text;
    try {
      const res = await automationSend({
        workspaceId: c.workspaceId,
        subTenantId: c.subTenantId,
        organizationId: ws.organizationId,
        mode: ws.environment === "test" ? "test" : "live",
        type: "marketing",
        to: m.email,
        fromEmail,
        fromName,
        // Reply-To is resolved inside automationSend per the org's reply mode
        // (capture into the Replies inbox by default), so campaign replies thread
        // back to the contact just like transactional ones.
        // Each recipient gets THEIR details in the template — name, first_name,
        // phone, and any custom fields on the contact record.
        variables: contactVariables(m),
        subject: useSubject,
        html: useHtml,
        text: useText,
        templateId: useTpl.id,
        templateVersion: useTpl.currentVersion,
        campaignId: c.id,
        counted: held,
      });
      if (res.suppressed) suppressed += 1;
      else sent += 1;
    } catch (err) {
      failed += 1;
      console.error(`[campaign] send to ${m.email} failed:`, err instanceof Error ? err.message : err);
    }
  }

  // Give back what never left: people on the do-not-send list, failures, a stop.
  if (held && members.length > sent) await releaseSends(ws.organizationId, "marketing", members.length - sent, "rootmail");

  await db
    .update(campaigns)
    .set({
      // A cancelled campaign stays cancelled — marking it "sent" would erase the
      // fact that someone stopped it, and the stats below are what say how far
      // it actually got before they did.
      status: cancelled ? "cancelled" : "sent",
      sentAt: new Date(),
      stats: {
        recipients: members.length,
        sent,
        suppressed,
        failed,
        ...(cancelled ? { cancelled: true, not_sent: members.length - sent - suppressed - failed } : {}),
      },
      updatedAt: new Date(),
    })
    .where(eq(campaigns.id, c.id));
}
