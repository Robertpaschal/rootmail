import { and, eq, inArray } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  AppError,
  env,
  Errors,
  generateRecoveryCode,
  generateTotpSecret,
  hashPassword,
  newId,
  openTryEnabled,
  ownRouteSandboxed,
  purchasesOpen,
  sendSystemEmail,
  sha256Hex,
  signMfaChallenge,
  totpUri,
  verifyMfaChallenge,
  verifyPassword,
  RECIPIENT_UNCONFIRMED,
  verifyTotp,
} from "@rootmail/core";
// `workspaces` is aliased: two functions in this file already bind a local
// `workspaces` (the user's list), and a shadowed table import is the kind of
// thing that reads fine and compiles fine right up until someone moves a query.
import { db, impersonationGrants, organizations, sessions, setPlatformOptOut, ssoConnections, type User, users, type Workspace, workspaces as workspacesTable } from "@rootmail/db";
import {
  createSession,
  defaultWorkspaceForUser,
  deleteSession,
  provisionAccount,
  resolveSession,
  upsertOAuthUser,
  noWorkspaceReason,
  userWorkspaces,
  workspaceForUser,
} from "../lib/auth";
import { consumeAuthToken, createAuthToken } from "../lib/auth-tokens";
import { passwordChangedEmail, passwordResetEmail, verificationEmail, welcomeEmail } from "../lib/emails";
import { clearAuthFailures, isLockedOut, recordAuthFailure } from "../lib/login-throttle";
import { betaInviteRequired, redeemBetaInvite } from "../lib/beta";
import { canMailNow, noteConfirmationAsked, platformRecipientsRestricted, UNCONFIRMED_ADDRESS_COPY, verificationMailRefused } from "../lib/platform-recipients";
import { ensureTesterIdentity } from "../lib/ses-provisioning";
import { signupAllowed } from "../lib/signup-limit";
import { serializeUser, serializeWorkspace } from "../lib/serialize";
import { storage } from "../lib/storage";
import { parse } from "../lib/validate";

// Avatar image sniffing (magic bytes). Mirrors the image subset of assets.ts's
// allowlist — no PDF; avatars are images only.
const AVATAR_TYPES: Array<{ ext: string; sniff: (b: Buffer) => boolean }> = [
  { ext: "png", sniff: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { ext: "jpg", sniff: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "gif", sniff: (b) => b.subarray(0, 4).toString("ascii") === "GIF8" },
  {
    ext: "webp",
    sniff: (b) =>
      b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
  },
];

const signupBody = z.object({
  email: z.string().email(),
  password: z.string().min(8, "Use at least 8 characters."),
  name: z.string().min(1).max(120).optional(),
  organization_name: z.string().min(1).max(120).optional(),
  /** Required while the closed beta is on — see lib/beta.ts. */
  invite_code: z.string().max(64).optional(),
});

const loginBody = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const oauthBody = z.object({
  provider: z.string().min(1),
  email: z.string().email(),
  name: z.string().optional(),
  email_verified: z.boolean().optional(),
  /** Closed beta: required to CREATE an account this way, ignored for sign-in. */
  invite_code: z.string().optional(),
});

const mfaVerifyBody = z
  .object({
    mfa_token: z.string().min(1),
    code: z.string().optional(),
    recovery_code: z.string().optional(),
  })
  .refine((b) => Boolean(b.code || b.recovery_code), {
    message: "Provide an authenticator code or a recovery code.",
  });

const mfaActivateBody = z.object({ code: z.string().min(6) });
const mfaDisableBody = z.object({ code: z.string().optional(), password: z.string().optional() });

const verifyEmailBody = z.object({ token: z.string().min(1) });
const forgotPasswordBody = z.object({ email: z.string().email() });
const resetPasswordBody = z.object({
  token: z.string().min(1),
  password: z.string().min(8, "Use at least 8 characters."),
});

const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000; // 1 hour

function bearerToken(req: FastifyRequest): string | undefined {
  const header = req.headers.authorization;
  if (!header) return undefined;
  const [scheme, token] = header.split(" ");
  if (!token || scheme?.toLowerCase() !== "bearer") return undefined;
  return token.trim();
}

async function requireSession(req: FastifyRequest) {
  const token = bearerToken(req);
  if (!token) throw Errors.unauthorized();
  const resolved = await resolveSession(token);
  if (!resolved) throw Errors.unauthorized();
  return resolved;
}

/** Mint a session and build the post-authentication payload (login + mfa/verify). */
async function sessionResponse(
  user: User,
  opts: { impersonatedByStaffId?: string; ttlMs?: number; activeWorkspaceId?: string | null } = {},
) {
  const workspaces = await userWorkspaces(user.id);
  if (workspaces.length === 0) {
    const reason = await noWorkspaceReason(user.id);
    if (reason) throw Errors.forbidden(reason);
  }
  // A caller may pin where the session lands (the staff door into our own
  // workspace does). Otherwise fall back to the first live workspace — fine for
  // a normal login, but NOT something to rely on for an identity that belongs
  // to more than one org, because `find` has no defined order.
  const pinned =
    opts.activeWorkspaceId != null
      ? (workspaces.find((w) => w.id === opts.activeWorkspaceId) ?? null)
      : null;
  const live = pinned ?? workspaces.find((w) => w.environment === "live") ?? workspaces[0] ?? null;
  const { token, session } = await createSession(user.id, live?.id ?? null, opts);
  return {
    user: serializeUser(user),
    workspaces: workspaces.map(serializeWorkspace),
    active_workspace: live ? serializeWorkspace(live) : null,
    session_token: token,
    session_expires_at: session.expiresAt,
    impersonating: session.impersonatedByStaffId != null,
  };
}

/**
 * Email a reset link, or ask Amazon to confirm the address first when our
 * provider would refuse it. A link we can't deliver is not sent: it would only
 * be recorded as refused, and the person would be told it was on its way.
 */
async function sendPasswordReset(user: User): Promise<void> {
  if (!(await canMailNow(user.email))) return;
  const token = await createAuthToken(user.id, "password_reset", PASSWORD_RESET_TTL_MS);
  const mail = passwordResetEmail(token, user.name);
  // security: if a suppression could stop this, one spam-click would be a
  // permanent, unrecoverable account lockout.
  await sendSystemEmail({ to: user.email, subject: mail.subject, html: mail.html, text: mail.text, cls: "security" });
}

/** Issue an email-verification token and enqueue the verification email. */
async function sendVerificationEmail(user: { id: string; email: string; name: string | null }): Promise<void> {
  const token = await createAuthToken(user.id, "email_verify", EMAIL_VERIFY_TTL_MS);
  const mail = verificationEmail(token, user.name);
  // security: proving you own the address is account integrity.
  await sendSystemEmail({ to: user.email, subject: mail.subject, html: mail.html, text: mail.text, cls: "security" });
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // --- Sign up ------------------------------------------------------------
  app.post("/v1/auth/signup", async (req, reply) => {
    // Anti-abuse: cap sign-ups per source IP.
    if (!(await signupAllowed(req.ip))) {
      throw Errors.rateLimited("Too many sign-ups from this network. Please try again later.");
    }
    const body = parse(signupBody, req.body);
    const email = body.email.toLowerCase();

    const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) throw Errors.conflict("An account with that email already exists.");

    // Closed beta: the code IS the door. Consumed before the account exists, so
    // a failed signup after this point costs a seat — the safe direction. The
    // message never distinguishes expired from used-up from never-existed; that
    // difference only helps someone guessing at codes.
    //
    // Open try-out (OPEN_TRY) keeps the code meaningful without making it the
    // door: a valid code still makes a beta tester, and no code makes an
    // ordinary account whose own-route sending stays capped while we are
    // sandboxed (packages/core/src/open-try.ts). An expired or used-up code
    // is not refused either: the people most likely to arrive with an old code
    // are the ones we invited and lost, and turning them away a second time is
    // the failure this switch exists to fix.
    let betaInviteId: string | null = null;
    if (betaInviteRequired()) {
      const invite = body.invite_code ? await redeemBetaInvite(body.invite_code) : null;
      if (!invite && !openTryEnabled()) {
        throw Errors.forbidden(
          "rootmail is in closed beta. You'll need an invite code to create an account.",
        );
      }
      betaInviteId = invite?.id ?? null;
    }

    const account = await provisionAccount({
      email,
      passwordHash: hashPassword(body.password),
      name: body.name,
      organizationName: body.organization_name,
      betaInviteId,
    });

    const { token, session } = await createSession(account.user.id, account.production.id);

    // Sandbox: our provider only delivers to addresses that have confirmed with
    // it, so ask Amazon to send them its confirmation now. Best-effort and
    // never awaited — it must not fail or slow the signup. The verification
    // email below is still sent: if it is refused, system-mail records that,
    // and /v1/auth/me tells the dashboard to explain instead of waiting.
    // Also while only CUSTOMER mail on our route is sandboxed (our own mail on
    // another provider): the confirmation is what lets their own-route test
    // sends reach their own inbox.
    if (platformRecipientsRestricted() || ownRouteSandboxed()) {
      void ensureTesterIdentity(email)
        .then((r) => {
          if (!r.ok) req.log.error({ email, reason: r.reason }, "tester verification failed at signup");
          else return noteConfirmationAsked(email);
        })
        .catch((err) => req.log.error({ err }, "tester verification threw at signup"));
    }

    // Kick off email verification (best-effort — never fail signup on it).
    try {
      await sendVerificationEmail(account.user);
    } catch (err) {
      req.log.warn({ err }, "verification email enqueue failed");
    }

    return reply.status(201).send({
      user: serializeUser(account.user),
      workspace: serializeWorkspace(account.production),
      active_workspace: serializeWorkspace(account.production),
      workspaces: [account.production, account.sandbox].map(serializeWorkspace),
      session_token: token,
      session_expires_at: session.expiresAt,
    });
  });

  // --- Log in -------------------------------------------------------------
  app.post("/v1/auth/login", async (req) => {
    const body = parse(loginBody, req.body);
    const email = body.email.toLowerCase();

    // If the org enforces SSO for this email domain, password login is off. This is
    // a domain-level check (no user enumeration) — it only reveals the SSO policy.
    const domain = email.split("@")[1] ?? "";
    if (domain) {
      const [enforced] = await db
        .select({ id: ssoConnections.id })
        .from(ssoConnections)
        .where(
          and(
            eq(ssoConnections.emailDomain, domain),
            eq(ssoConnections.enforced, true),
            eq(ssoConnections.active, true),
          ),
        )
        .limit(1);
      if (enforced) {
        throw Errors.forbidden("Your organization requires single sign-on. Use “Log in with SSO”.");
      }
    }

    if (await isLockedOut("pw", email)) {
      throw Errors.rateLimited("Too many failed login attempts. Try again in a few minutes.");
    }

    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    // Verify even when the user is missing to keep timing uniform.
    const ok = verifyPassword(body.password, user?.passwordHash);
    if (!user || !ok) {
      await recordAuthFailure("pw", email);
      throw Errors.unauthorized("Invalid email or password.");
    }
    await clearAuthFailures("pw", email);

    // MFA gate: return a short-lived challenge instead of a session; the client
    // completes login at /v1/auth/mfa/verify with a TOTP or recovery code.
    if (user.mfaEnabledAt) {
      return { mfa_required: true, mfa_token: signMfaChallenge(user.id) };
    }

    return sessionResponse(user);
  });

  // --- Social login upsert (internal; called by the dashboard) ------------
  // The dashboard completes the OAuth dance, then exchanges the verified email
  // here for a session. Guarded by a shared secret so only first-party callers
  // can mint sessions.
  app.post("/v1/auth/oauth", async (req, reply) => {
    if (!env.INTERNAL_API_SECRET) throw Errors.notFound("Social login is not enabled.");
    const provided = req.headers["x-rootmail-internal"];
    if (provided !== env.INTERNAL_API_SECRET) throw Errors.unauthorized();

    const body = parse(oauthBody, req.body);
    const email = body.email.toLowerCase();

    /*
     * The closed beta has to be closed on EVERY door.
     *
     * This endpoint provisions an account for any verified Google or GitHub
     * address, and it never asked for an invite code — so while the password
     * form politely refused strangers, "Continue with Google" let them
     * straight in and dropped them on onboarding. The gate was real and the
     * beta was not.
     *
     * Signing IN is untouched: an existing tester keeps using the button they
     * always used. Only CREATION needs a code, which is the same rule the
     * password form follows.
     */
    let betaInviteId: string | null = null;
    if (betaInviteRequired()) {
      const [known] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
      if (!known) {
        const invite = body.invite_code ? await redeemBetaInvite(body.invite_code) : null;
        // Same rule as the password form: with open try-out on, no code (or
        // a stale one) makes an ordinary capped account instead of a refusal.
        if (!invite && !openTryEnabled()) {
          throw Errors.forbidden(
            "rootmail is in closed beta. You'll need an invite code to create an account. Ask for one at rootmail.io/beta, then sign up with it.",
          );
        }
        betaInviteId = invite?.id ?? null;
      }
    }

    const { user, created } = await upsertOAuthUser({
      email,
      name: body.name,
      emailVerified: body.email_verified ?? true,
      betaInviteId,
    });

    // Sandbox: the same ask as the password form. A Google or GitHub signup
    // proves the address to us, not to our email provider, so without this the
    // new account's first send to its own address (what onboarding asks for)
    // is refused until they find the in-app "send me the confirmation email".
    // Best-effort and never awaited.
    if (created && (platformRecipientsRestricted() || ownRouteSandboxed())) {
      void ensureTesterIdentity(email)
        .then((r) => {
          if (!r.ok) req.log.error({ email, reason: r.reason }, "tester verification failed at oauth signup");
        })
        .catch((err) => req.log.error({ err }, "tester verification threw at oauth signup"));
    }

    // OAuth signups are verified on creation (they skip the verify-email step), so
    // welcome them here instead. Best-effort.
    if (created) {
      try {
        const mail = welcomeEmail(user.name);
        await sendSystemEmail({ to: user.email, subject: mail.subject, html: mail.html, text: mail.text, cls: "transactional" });
      } catch (err) {
        req.log.warn({ err }, "oauth welcome email enqueue failed");
      }
    }

    const workspaces = await userWorkspaces(user.id);
    const live = workspaces.find((w) => w.environment === "live") ?? workspaces[0] ?? null;
    const { token, session } = await createSession(user.id, live?.id ?? null);

    return reply.status(created ? 201 : 200).send({
      user: serializeUser(user),
      workspaces: workspaces.map(serializeWorkspace),
      active_workspace: live ? serializeWorkspace(live) : null,
      session_token: token,
      session_expires_at: session.expiresAt,
    });
  });

  // --- Current user -------------------------------------------------------
  // Build the /me payload from a resolved session — reused by the switcher.
  async function mePayload(user: User, session: { activeWorkspaceId: string | null; impersonatedByStaffId: string | null }) {
    const workspaces = await userWorkspaces(user.id);
    const active =
      (session.activeWorkspaceId
        ? await workspaceForUser(user.id, session.activeWorkspaceId)
        : null) ?? (await defaultWorkspaceForUser(user.id));
    // Whether the active org has finished the post-signup wizard — the dashboard
    // shell routes incomplete orgs to /onboarding. No workspace = nothing to onboard.
    let onboardingCompleted = true;
    // Are we inside rootmail's OWN account? The shell needs to say so plainly:
    // this workspace's audience is every customer we have, and mistaking it for
    // a customer's is the one confusion with a blast radius.
    let internal = false;
    // A closed-beta tester. The shell shows them an always-visible strip: a
    // tester who forgets they are testing files no bugs, they just quietly
    // decide the product is mediocre.
    let beta = false;
    if (active) {
      const [org] = await db
        .select({
          done: organizations.onboardingCompletedAt,
          isInternal: organizations.isInternal,
          isBeta: organizations.isBeta,
        })
        .from(organizations)
        .where(eq(organizations.id, active.organizationId))
        .limit(1);
      onboardingCompleted = org ? org.done != null : true;
      internal = org?.isInternal ?? false;
      beta = org?.isBeta ?? false;
    }
    // Someone on two teams has two sets of workspaces, often with the same names.
    const orgIds = [...new Set(workspaces.map((w) => w.organizationId))];
    const orgs = orgIds.length
      ? await db.select({ id: organizations.id, name: organizations.name }).from(organizations).where(inArray(organizations.id, orgIds))
      : [];
    const withOrg = (w: Workspace) => ({
      ...serializeWorkspace(w),
      organization: { id: w.organizationId, name: orgs.find((o) => o.id === w.organizationId)?.name ?? null },
    });
    return {
      user: serializeUser(user),
      workspaces: workspaces.map(withOrg),
      active_workspace: active ? withOrg(active) : null,
      impersonating: session.impersonatedByStaffId != null,
      internal,
      beta,
      onboarding_completed: onboardingCompleted,
      // Whether the dashboard may offer more of anything that costs money.
      purchases_open: purchasesOpen(),
      // Our verification email was refused because the address hasn't
      // confirmed with our provider: the banner explains, not "check your inbox".
      email_verification_blocked:
        !user.emailVerifiedAt && platformRecipientsRestricted() ? await verificationMailRefused(user.email) : false,
    };
  }

  app.get("/v1/auth/me", async (req) => {
    const { user, session } = await requireSession(req);
    return mePayload(user, session);
  });

  // --- Multi-account: identify a roster of session tokens -----------------
  /*
   * The dashboard lets one browser hold several SIGNED-IN IDENTITIES at once
   * (an agency with their own account plus a seat under a client's email, a
   * freelancer with two businesses). Each identity is a separate `users` row
   * with its own session token, kept in its own httpOnly cookie. To draw the
   * switcher the dashboard needs a name and an email for each token it holds.
   *
   * ── WHY THIS IS NOT A PRIVILEGE ESCALATION ─────────────────────────────
   * Every token in the body is resolved INDEPENDENTLY and answers only for
   * itself. Holding a valid session for account A buys you nothing about
   * account B — B's row comes back only because the caller demonstrated
   * possession of B's token by sending it. This endpoint is therefore exactly
   * N calls to /v1/auth/me with N different Bearers, collapsed into one round
   * trip (the switcher renders on every page; N sequential /me calls would run
   * ~4 queries each, this runs one query total).
   *
   * ── WHY IT STILL DEMANDS A BEARER ──────────────────────────────────────
   * Without one it would be an unauthenticated "is this token alive?" oracle
   * that anyone could point a list of guesses at. Requiring a live session
   * doesn't make guessing harder in theory, but it keeps the endpoint off the
   * public surface and inside the rate-limited, authenticated plane.
   *
   * A token that is unknown, revoked or expired is simply ABSENT from the
   * response — never an error, never a reason. The dashboard drops it from the
   * roster. `ref` is the caller's own index, so nothing has to echo a token
   * back to identify the row.
   */
  const accountsBody = z.object({
    // Bounded to keep the query small; the dashboard caps the roster lower.
    tokens: z.array(z.string().min(1).max(200)).max(8),
  });
  app.post("/v1/auth/accounts", async (req) => {
    await requireSession(req);
    const { tokens } = parse(accountsBody, req.body);
    if (tokens.length === 0) return { object: "list", data: [] };

    // hash → the FIRST index that produced it, so a duplicated token doesn't
    // duplicate a row in the switcher.
    const refByHash = new Map<string, number>();
    tokens.forEach((t, i) => {
      const h = sha256Hex(t);
      if (!refByHash.has(h)) refByHash.set(h, i);
    });

    const rows = await db
      .select({
        tokenHash: sessions.tokenHash,
        expiresAt: sessions.expiresAt,
        impersonatedByStaffId: sessions.impersonatedByStaffId,
        userId: users.id,
        email: users.email,
        name: users.name,
        avatarUrl: users.avatarUrl,
        workspaceName: workspacesTable.name,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      // The workspace this session was last on — it's what makes the switcher
      // legible as a HIERARCHY (account ⊃ workspace) rather than a second
      // dropdown that looks just like the workspace picker beside it.
      .leftJoin(workspacesTable, eq(workspacesTable.id, sessions.activeWorkspaceId))
      .where(inArray(sessions.tokenHash, [...refByHash.keys()]));

    const now = Date.now();
    return {
      object: "list",
      data: rows
        .filter((r) => r.expiresAt.getTime() > now)
        .map((r) => ({
          ref: refByHash.get(r.tokenHash) ?? -1,
          // Deliberately NOT serializeUser(): the switcher needs an identity,
          // not a profile. MFA state and email preferences of a background
          // account have no business on a page rendered for another one.
          user: {
            id: r.userId,
            object: "user" as const,
            email: r.email,
            name: r.name,
            avatar_url: r.avatarUrl,
          },
          active_workspace_name: r.workspaceName,
          impersonating: r.impersonatedByStaffId != null,
        }))
        .filter((r) => r.ref >= 0)
        .sort((a, b) => a.ref - b.ref),
    };
  });

  // --- Switch the session's active workspace ------------------------------
  // The dashboard's workspace switcher posts here. Validates that the target
  // belongs to the user's org, persists it on the session, and returns the
  // fresh /me payload so the caller can revalidate.
  const activeWorkspaceBody = z.object({ workspace_id: z.string().min(1) });
  app.post("/v1/auth/active-workspace", async (req) => {
    const { user, session } = await requireSession(req);
    const { workspace_id } = parse(activeWorkspaceBody, req.body);

    const target = await workspaceForUser(user.id, workspace_id);
    if (!target) throw Errors.notFound("Workspace not found");

    await db
      .update(sessions)
      .set({ activeWorkspaceId: target.id })
      .where(eq(sessions.id, session.id));

    return mePayload(user, { ...session, activeWorkspaceId: target.id });
  });

  // --- Email preferences (the signed-in user) -----------------------------
  // In-app counterpart to the announcement unsubscribe link. Toggles whether the
  // user receives staff broadcast announcements; essential account/security mail
  // is always sent.
  const prefsBody = z.object({ announcement_opt_out: z.boolean() });
  app.post("/v1/auth/preferences", async (req) => {
    const { user } = await requireSession(req);
    const body = parse(prefsBody, req.body);
    const [updated] = await db
      .update(users)
      .set({ announcementOptOutAt: body.announcement_opt_out ? new Date() : null, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    // Mirror the preference onto our own suppression list, so the product's own
    // gate is what stops the mail. Best-effort: a failure here must not make the
    // toggle look broken, and the column above still drives the recipient list.
    await setPlatformOptOut(updated.email, body.announcement_opt_out).catch(() => {});
    return serializeUser(updated);
  });

  // --- Profile (display name + avatar) ------------------------------------
  // Personal, so it needs only a session (not a workspace permission) — even a
  // read-only member can set their own name and picture.
  const profileBody = z.object({
    name: z.string().trim().max(120).nullish(),
    remove_avatar: z.boolean().optional(),
  });
  app.post("/v1/auth/profile", async (req) => {
    const { user } = await requireSession(req);
    const body = parse(profileBody, req.body);
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (body.name !== undefined) patch.name = body.name ? body.name : null;
    if (body.remove_avatar) patch.avatarUrl = null;
    const [updated] = await db.update(users).set(patch).where(eq(users.id, user.id)).returning();
    return serializeUser(updated);
  });

  // Avatar upload — multipart image, stored via the same pluggable asset store
  // (local dir or S3) as content assets; the resulting URL is saved on the user.
  app.post("/v1/auth/avatar", async (req) => {
    const { user } = await requireSession(req);
    const data = await req.file();
    if (!data) throw Errors.badRequest("No file uploaded. Send a multipart 'file' field.");
    const buf = await data.toBuffer();
    if (data.file.truncated) throw Errors.badRequest("Image exceeds the upload size limit.");
    const match = AVATAR_TYPES.find((a) => a.sniff(buf));
    if (!match) throw Errors.validation("Unsupported image. Allowed: PNG, JPEG, GIF, WEBP.");
    const stored = await storage.put(`${newId("asset")}.${match.ext}`, buf);
    const [updated] = await db
      .update(users)
      .set({ avatarUrl: stored.url, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .returning();
    return serializeUser(updated);
  });

  // --- Log out ------------------------------------------------------------
  app.post("/v1/auth/logout", async (req) => {
    const token = bearerToken(req);
    if (token) await deleteSession(token);
    return { ok: true };
  });

  // --- Accept an impersonation handoff ------------------------------------
  // The admin app hands the dashboard a one-time code (never the session token).
  // Here we exchange it for a short-lived, impersonation-marked customer session.
  const impersonateAcceptBody = z.object({ code: z.string().min(1) });
  app.post("/v1/auth/impersonate/accept", async (req) => {
    const { code } = parse(impersonateAcceptBody, req.body);
    const [grant] = await db
      .select()
      .from(impersonationGrants)
      .where(eq(impersonationGrants.codeHash, sha256Hex(code)))
      .limit(1);
    if (!grant || grant.usedAt || grant.expiresAt.getTime() <= Date.now()) {
      throw Errors.unauthorized("This impersonation link is invalid or has expired.");
    }
    // One-time: consume immediately.
    await db
      .update(impersonationGrants)
      .set({ usedAt: new Date() })
      .where(eq(impersonationGrants.id, grant.id));
    const [user] = await db.select().from(users).where(eq(users.id, grant.targetUserId)).limit(1);
    if (!user) throw Errors.notFound("User not found");
    return sessionResponse(user, {
      impersonatedByStaffId: grant.staffUserId,
      ttlMs: 30 * 60 * 1000,
      // Null for support impersonation (land in the customer's own default);
      // set for the staff door, which must open OUR workspace and not whichever
      // one the identity happens to reach first.
      activeWorkspaceId: grant.workspaceId,
    });
  });

  // --- MFA: complete login with a TOTP or recovery code -------------------
  app.post("/v1/auth/mfa/verify", async (req) => {
    const body = parse(mfaVerifyBody, req.body);
    const userId = verifyMfaChallenge(body.mfa_token);
    if (!userId) throw Errors.unauthorized("That took too long. Log in again.");
    if (await isLockedOut("mfa", userId)) {
      throw Errors.rateLimited("Too many incorrect codes. Try again in a few minutes.");
    }

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!user || !user.mfaEnabledAt || !user.mfaSecret) throw Errors.unauthorized();

    let passed = false;
    if (body.code) {
      passed = verifyTotp(user.mfaSecret, body.code);
    } else if (body.recovery_code) {
      const codes = user.mfaRecoveryCodes ?? [];
      const candidate = body.recovery_code.trim().toLowerCase();
      const idx = codes.findIndex((hash) => verifyPassword(candidate, hash));
      if (idx >= 0) {
        passed = true;
        // Recovery codes are single-use.
        await db
          .update(users)
          .set({ mfaRecoveryCodes: codes.filter((_, i) => i !== idx), updatedAt: new Date() })
          .where(eq(users.id, user.id));
      }
    }
    if (!passed) {
      await recordAuthFailure("mfa", userId);
      throw Errors.unauthorized("Invalid code.");
    }
    await clearAuthFailures("mfa", userId);

    return sessionResponse(user);
  });

  // --- MFA: begin enrollment (returns the secret + otpauth URI) -----------
  app.post("/v1/auth/mfa/setup", async (req) => {
    const { user } = await requireSession(req);
    if (user.mfaEnabledAt) throw Errors.conflict("MFA is already enabled.");
    const secret = generateTotpSecret();
    await db.update(users).set({ mfaSecret: secret, updatedAt: new Date() }).where(eq(users.id, user.id));
    return { secret, otpauth_uri: totpUri(secret, user.email) };
  });

  // --- MFA: activate after confirming a code (recovery codes shown once) ---
  app.post("/v1/auth/mfa/activate", async (req) => {
    const { user } = await requireSession(req);
    const body = parse(mfaActivateBody, req.body);
    if (user.mfaEnabledAt) throw Errors.conflict("MFA is already enabled.");
    if (!user.mfaSecret) throw Errors.badRequest("Start MFA setup first.");
    if (!verifyTotp(user.mfaSecret, body.code)) {
      throw Errors.badRequest("That code didn't match. Check your authenticator and try again.");
    }
    const recoveryCodes = Array.from({ length: 10 }, () => generateRecoveryCode());
    await db
      .update(users)
      .set({
        mfaEnabledAt: new Date(),
        mfaRecoveryCodes: recoveryCodes.map((c) => hashPassword(c)),
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id));
    return { enabled: true, recovery_codes: recoveryCodes };
  });

  // --- MFA: disable (requires a current code or the account password) -----
  app.post("/v1/auth/mfa/disable", async (req) => {
    const { user } = await requireSession(req);
    const body = parse(mfaDisableBody, req.body);
    if (!user.mfaEnabledAt) return { enabled: false };
    const okCode = Boolean(body.code && user.mfaSecret && verifyTotp(user.mfaSecret, body.code));
    const okPassword = Boolean(body.password && verifyPassword(body.password, user.passwordHash));
    if (!okCode && !okPassword) {
      throw Errors.unauthorized("Provide a valid code or your password to disable MFA.");
    }
    await db
      .update(users)
      .set({ mfaSecret: null, mfaEnabledAt: null, mfaRecoveryCodes: null, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    return { enabled: false };
  });

  // --- Email verification -------------------------------------------------
  app.post("/v1/auth/verify-email", async (req) => {
    const body = parse(verifyEmailBody, req.body);
    const userId = await consumeAuthToken(body.token, "email_verify");
    if (!userId) throw Errors.badRequest("This verification link is invalid or has expired.");
    await db
      .update(users)
      .set({ emailVerifiedAt: new Date(), updatedAt: new Date() })
      .where(eq(users.id, userId));

    // Welcome aboard — dogfood our own pipeline (best-effort).
    try {
      const [u] = await db
        .select({ email: users.email, name: users.name })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (u) {
        const mail = welcomeEmail(u.name);
        await sendSystemEmail({ to: u.email, subject: mail.subject, html: mail.html, text: mail.text, cls: "transactional" });
      }
    } catch (err) {
      req.log.warn({ err }, "welcome email enqueue failed");
    }
    return { verified: true };
  });

  app.post("/v1/auth/verify-email/resend", async (req) => {
    const { user } = await requireSession(req);
    if (user.emailVerifiedAt) return { verified: true };
    // Don't enqueue mail the provider is certain to refuse and then answer "sent".
    const ready = await canMailNow(user.email).catch((err) => {
      req.log.error({ err }, "tester verification failed on resend");
      return false;
    });
    if (!ready) throw new AppError(409, RECIPIENT_UNCONFIRMED, UNCONFIRMED_ADDRESS_COPY);
    await sendVerificationEmail(user);
    return { sent: true };
  });

  // --- Password reset -----------------------------------------------------
  app.post("/v1/auth/forgot-password", async (req) => {
    const body = parse(forgotPasswordBody, req.body);
    const email = body.email.toLowerCase();
    const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    // Everything about THIS account happens after the answer, which is the same
    // for every address: neither its words nor how long it takes say who has an
    // account here.
    if (user?.passwordHash) {
      void sendPasswordReset(user).catch((err) => req.log.error({ err }, "password reset mail failed"));
    }
    // While our provider only delivers to addresses that have confirmed with it,
    // someone new to us gets Amazon's email first and has to ask again after it.
    return { ok: true, confirm_first: platformRecipientsRestricted() };
  });

  app.post("/v1/auth/reset-password", async (req) => {
    const body = parse(resetPasswordBody, req.body);
    const userId = await consumeAuthToken(body.token, "password_reset");
    if (!userId) throw Errors.badRequest("This reset link is invalid or has expired.");
    await db
      .update(users)
      .set({ passwordHash: hashPassword(body.password), updatedAt: new Date() })
      .where(eq(users.id, userId));
    // A reset invalidates existing sessions — force a fresh login everywhere.
    await db.delete(sessions).where(eq(sessions.userId, userId));
    // Out-of-band security notice confirming the change (best-effort).
    const [changed] = await db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (changed) {
      const mail = passwordChangedEmail(changed.name);
      // security, and the single most important one to classify correctly.
      // "Your password was changed" is the warning that reaches the real owner
      // when someone else changes it. An attacker's ideal outcome is that this
      // email is suppressed — so no preference, complaint or manual entry may
      // stop it. Only a hard bounce, which means the address isn't there.
      await sendSystemEmail({
        to: changed.email,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
        cls: "security",
      }).catch(() => {});
    }
    return { reset: true };
  });
}
