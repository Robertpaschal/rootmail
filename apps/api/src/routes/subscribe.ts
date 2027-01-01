import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import {
  env,
  Errors,
  subscribeConfirmEmail,
  subscribeConfirmUrl,
  verifySubscribeConfirmToken,
  SUBSCRIBE_ADDRESS_COOLDOWN_SEC,
  SUBSCRIBE_LIST_HOURLY_CAP,
  checkAndCount,
} from "@rootmail/core";
import {
  admitSubscriber,
  confirmationBlocked,
  db,
  emitContactEvent,
  lists,
  markConfirmation,
  organizations,
  signupSender,
  waitingSignups,
  workspaces,
} from "@rootmail/db";
import { ownerVerified } from "../lib/limits";
import { dispatchMessage } from "../lib/dispatch";
import { unsubPage } from "../lib/unsub-page";
import { parse } from "../lib/validate";

// PUBLIC audience-growth surface: the hosted signup page and any embedded form
// on the customer's own site post here; the double opt-in confirmation link
// lands here. No auth — the list must have signup enabled, the confirm token is
// HMAC-signed, and a honeypot field swallows dumb bots.

const subscribeBody = z.object({
  list_id: z.string().min(1),
  email: z.string().email(),
  name: z.string().trim().max(120).optional(),
  /** Honeypot — humans never fill it; bots do. Silently accepted + dropped. */
  website: z.string().optional(),
});

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

interface ListContext {
  list: typeof lists.$inferSelect;
  workspace: typeof workspaces.$inferSelect;
  org: typeof organizations.$inferSelect;
}

async function loadListContext(listId: string): Promise<ListContext | null> {
  const [row] = await db
    .select({ list: lists, workspace: workspaces, org: organizations })
    .from(lists)
    .innerJoin(workspaces, eq(workspaces.id, lists.workspaceId))
    .innerJoin(organizations, eq(organizations.id, workspaces.organizationId))
    .where(eq(lists.id, listId))
    .limit(1);
  return row ?? null;
}

type SubscribeState = "confirm_sent" | "subscribed" | "waitlisted";

export async function subscribeRoutes(app: FastifyInstance): Promise<void> {
  // The embed form on a customer's site posts urlencoded; parse it app-wide (this
  // content type is used nowhere else).
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    try {
      done(null, Object.fromEntries(new URLSearchParams(body as string)));
    } catch (err) {
      done(err as Error);
    }
  });

  // --- Branding info for the hosted page (public, read-only) ---------------
  app.get("/v1/subscribe/info", async (req) => {
    const { list: listId } = parse(z.object({ list: z.string().min(1) }), req.query);
    const ctx = await loadListContext(listId);
    if (!ctx || !ctx.list.signupEnabled) throw Errors.notFound("This signup page isn't available.");
    return {
      object: "subscribe_info",
      list_id: ctx.list.id,
      audience_name: ctx.list.name,
      org_name: ctx.org.name,
      double_opt_in: ctx.list.doubleOptIn,
      redirect_url: ctx.list.signupRedirectUrl,
    };
  });

  // --- Subscribe (hosted page fetch OR embedded form post) ------------------
  app.post("/v1/subscribe", async (req, reply) => {
    const isForm = (req.headers["content-type"] ?? "").includes("application/x-www-form-urlencoded");
    const body = parse(subscribeBody, req.body);

    const finish = (state: SubscribeState) => {
      if (isForm) {
        // Embedded forms get sent to the hosted page's styled state screen.
        const base = env.DASHBOARD_URL.replace(/\/$/, "");
        return reply.redirect(`${base}/subscribe/${encodeURIComponent(body.list_id)}?state=${state}`, 303);
      }
      return reply.send({
        object: "subscription",
        state,
        ...(state === "waitlisted" ? { message: "Your place is saved. The confirmation email will come as soon as it can be sent." } : {}),
      });
    };

    // Honeypot tripped — pretend success, change nothing.
    if (body.website && body.website.trim() !== "") return finish("confirm_sent");

    const ctx = await loadListContext(body.list_id);
    if (!ctx || !ctx.list.signupEnabled) throw Errors.notFound("This audience isn't accepting signups.");
    const email = body.email.trim().toLowerCase();
    const name = body.name?.trim() || undefined;

    // Rate limits BEFORE anything that sends. Unauthenticated endpoint, one real
    // email per POST, list ids visible in the hosted page URL — without these,
    // pointing a loop at someone's address makes us the delivery mechanism for
    // the abuse. Both refusals report success: telling an unauthenticated caller
    // "that address is rate-limited" confirms the address is on the list.
    const perAddress = await checkAndCount(
      `sub:${ctx.list.id}:${email}`,
      1,
      SUBSCRIBE_ADDRESS_COOLDOWN_SEC,
    );
    if (!perAddress.allowed) {
      const waits = (await waitingSignups(ctx.list.id)).some((w) => w.email === email);
      return finish(waits ? "waitlisted" : "confirm_sent");
    }

    const perList = await checkAndCount(`sub:list:${ctx.list.id}`, SUBSCRIBE_LIST_HOURLY_CAP, 3600);
    if (!perList.allowed) return finish("confirm_sent");

    if (ctx.list.doubleOptIn) {
      // Ask first, add on confirm. The person is written down before anything is
      // sent: if the email can't go out now they wait, and the worker sends it when
      // it can. Never added without confirming, and never told to check their inbox
      // for a message that didn't leave.
      const from = await signupSender(ctx.org, ctx.list.subTenantId);
      let waiting = await confirmationBlocked(ctx.org, ctx.workspace, ctx.list.subTenantId, from.email, email);
      if (!waiting && !(await ownerVerified(ctx.org.id))) waiting = "sending_stopped";
      await emitContactEvent({
        workspaceId: ctx.workspace.id,
        subTenantId: ctx.list.subTenantId,
        listId: ctx.list.id,
        email,
        kind: "subscribed",
        metadata: { source: "form", pending_confirmation: true, confirmation: "waiting", reason: waiting ?? "not_sent", ...(name ? { name } : {}) },
      });
      if (waiting) return finish("waitlisted");
      try {
        await dispatchMessage({
          workspace: ctx.workspace,
          subTenantId: ctx.list.subTenantId,
          org: ctx.org,
          mode: ctx.workspace.environment,
          type: "transactional",
          to: email,
          fromEmail: from.email,
          fromName: from.name,
          ...subscribeConfirmEmail({
            orgName: from.name,
            audienceName: ctx.list.name,
            confirmUrl: subscribeConfirmUrl({ w: ctx.workspace.id, l: ctx.list.id, e: email, ...(name ? { n: name } : {}) }),
          }),
          actor: { actor: "system", actorId: null },
          ip: req.ip,
        });
      } catch (err) {
        req.log.warn({ err }, "signup confirmation not sent");
        return finish("waitlisted");
      }
      await markConfirmation(ctx.list.id, email, "sent");
      return finish("confirm_sent");
    }

    const res = await admitSubscriber({
      workspaceId: ctx.workspace.id,
      subTenantId: ctx.list.subTenantId,
      list: { id: ctx.list.id, signupTag: ctx.list.signupTag },
      email,
      name,
      source: "form",
    });
    return finish(res.state === "subscribed" ? "subscribed" : "waitlisted");
  });

  // --- Double opt-in confirmation landing ----------------------------------
  app.get("/v1/subscribe/confirm", async (req, reply) => {
    const { token } = req.query as { token?: string };
    const payload = token ? verifySubscribeConfirmToken(token) : null;
    if (!payload) {
      return reply
        .type("text/html")
        .code(400)
        .send(unsubPage("Invalid link", "<p>This confirmation link is invalid or has expired.</p>"));
    }

    const ctx = await loadListContext(payload.l);
    if (!ctx || ctx.workspace.id !== payload.w) {
      return reply
        .type("text/html")
        .code(404)
        .send(unsubPage("Not available", "<p>This audience no longer exists.</p>"));
    }

    const res = await admitSubscriber({
      workspaceId: ctx.workspace.id,
      subTenantId: ctx.list.subTenantId,
      list: { id: ctx.list.id, signupTag: ctx.list.signupTag },
      email: payload.e,
      name: payload.n ?? null,
      source: "form",
      confirmed: true,
    });

    const redirect = ctx.list.signupRedirectUrl;
    const continueHtml = redirect
      ? `<p><a class="btn" href="${escapeHtml(redirect)}">Continue to ${escapeHtml(ctx.org.name)}</a></p>`
      : "";
    // Waitlisted still reads as success to the subscriber — the OWNER sees the
    // truth (and the fix) on the audience's growth panel; the subscriber is
    // admitted automatically the moment room frees up.
    return reply
      .type("text/html")
      .send(
        unsubPage(
          res.state === "subscribed" ? "You're subscribed" : "Almost there",
          `<p>${escapeHtml(payload.e)} ${res.state === "subscribed" ? `is now subscribed to <strong>${escapeHtml(ctx.list.name)}</strong> from ${escapeHtml(ctx.org.name)}.` : `is confirmed — ${escapeHtml(ctx.org.name)} will finish adding you shortly.`}</p>${continueHtml}`,
        ),
      );
  });
}
