import { env } from "@rootmail/core";

// Platform/transactional email bodies (verification, password reset). Plain,
// email-client-safe HTML with a text fallback.

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

function dashboardOrigin(): string {
  return (env.DASHBOARD_URL ?? "http://localhost:3001").replace(/\/$/, "");
}

/**
 * §14 house style for the mail rootmail itself sends: the same ink pill as the
 * product's primary button, on the same warm white, with the brass mark. Inline
 * styles and a table frame only, because mail clients strip <style> and most
 * layout CSS. Text versions are unchanged and stay the source of truth.
 */
function button(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;padding:13px 24px;background:#181614;color:#fbfaf7;border-radius:999px;text-decoration:none;font-weight:600;font-size:15px;box-shadow:0 1px 0 rgba(0,0,0,.08)">${label}</a>`;
}

/** Quiet text: the warm grey the product uses for secondary copy. */
const MUTED = "color:#6f685f;font-size:13px";

/**
 * A headline in the product's voice: Geist-weight sans with one Instrument
 * Serif italic accent. Mail clients fall back to Georgia for the accent, which
 * keeps the same shape.
 */
interface Head {
  title: string;
  accent?: string;
}

function wrap(inner: string, head?: Head): string {
  const h = head
    ? `<h1 style="margin:0 0 16px;font-size:26px;line-height:1.2;font-weight:600;letter-spacing:-.02em;color:#181614">${head.title}` +
      (head.accent
        ? ` <em style="font-family:'Instrument Serif',Georgia,'Times New Roman',serif;font-weight:400;font-style:italic;letter-spacing:0;color:#8a5a06">${head.accent}</em>`
        : "") +
      `</h1>`
    : "";
  return (
    `<div style="background:#f7f5f0;padding:32px 16px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto"><tr><td>` +
    `<p style="margin:0 0 20px;font-size:16px;font-weight:600;color:#181614;letter-spacing:-.01em">` +
    `<span style="display:inline-block;width:26px;height:26px;line-height:26px;text-align:center;border-radius:8px;background:#f2b530;color:#1f1608;font-size:14px;vertical-align:middle;margin-right:8px">&#9993;</span>` +
    `<span style="vertical-align:middle">rootmail</span></p>` +
    // A brass edge on the sheet, the same accent the product uses for "you can act on this".
    `<div style="background:#ffffff;border:1px solid #ebe6dd;border-top:3px solid #f2b530;border-radius:22px;padding:30px 28px 26px;line-height:1.6;color:#181614;font-size:15px;box-shadow:0 1px 2px rgba(24,22,20,.04),0 12px 32px -16px rgba(24,22,20,.12)">${h}${inner}</div>` +
    `<p style="margin:18px 4px 0;color:#7a746c;font-size:12px;line-height:1.5">You’re getting this because of your rootmail account.</p>` +
    // The site's footer mark, quiet: a big pale wordmark that sits like a watermark.
    `<p aria-hidden="true" style="margin:22px 0 0;font-size:76px;line-height:.78;font-weight:700;letter-spacing:-.055em;color:#ebe4d7;text-align:center;overflow:hidden;mso-hide:all">rootmail</p>` +
    `</td></tr></table></div>`
  );
}

/** Escape user-controlled text before interpolating into email HTML. */
function esc(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );
}

function domain(): string {
  return env.ROOTMAIL_DOMAIN;
}

export function verificationEmail(token: string, name?: string | null): EmailContent {
  const link = `${dashboardOrigin()}/verify-email?token=${encodeURIComponent(token)}`;
  const hi = name ? `Hi ${name},` : "Hi,";
  return {
    subject: "Verify your email",
    text: `${hi}\n\nConfirm your email to finish setting up your rootmail account:\n${link}\n\nThis link expires in 24 hours. If you didn't sign up, you can ignore this email.`,
    html: wrap(
      `<p>${hi}</p><p>Confirm your email to finish setting up your rootmail account.</p>` +
        `<p>${button(link, "Verify email")}</p>` +
        `<p style="${MUTED}">Or paste this link:<br>${link}</p>` +
        `<p style="${MUTED}">This link expires in 24 hours. If you didn't sign up, ignore this email.</p>`,
      { title: "Confirm your email,", accent: "and you’re in." },
    ),
  };
}

/**
 * The first thing a new account hears from us.
 *
 * It used to say "grab an API key and send your first email, or explore the
 * docs" — the pitch from when rootmail sold itself to developers. That is the
 * wrong first sentence for almost everyone who signs up now: a small business
 * owner reads "API key" and concludes they need someone technical, which is
 * the exact belief the product exists to disprove.
 *
 * So it says what they can do, in their words, and points at the one screen
 * that gets them there. Developers still get an API key — from Developers →
 * API keys, on demand — and they will find it without being told in a welcome
 * email.
 */
export function welcomeEmail(name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const dash = dashboardOrigin();
  return {
    subject: "Welcome to rootmail \u{1F44B}",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nYour email is verified and your account is ready.\n\n` +
      `Every email your business sends — receipts and newsletters — now lives in one place. ` +
      `One list, one reputation, one place to look.\n\n` +
      `What's in there:\n` +
      `  - Receipts and alerts — the mail your site sends when someone buys or resets a password\n` +
      `  - Newsletters and campaigns — write once, send to a list you own, see who opened it\n` +
      `  - A design studio — build the email by dragging, not by writing HTML\n` +
      `  - Replies come back to you — answers land in a shared inbox, not a no-reply void\n` +
      `  - An assistant that does the work — draft a template, build a sequence, explain a bounce\n\n` +
      `Start here: ${dash}\n\n` +
      `We'll walk you through the couple of things that matter first: who you're sending as, ` +
      `and who you're sending to. Nothing to install, and no code unless you want it.\n\n` +
      `— The rootmail team`,
    html: wrap(
      `<p>${hi}</p>` +
        `<p>Your email is verified and your account is ready.</p>` +
        `<p>Every email your business sends — receipts and newsletters — now lives in one place. ` +
        `One list, one reputation, one place to look.</p>` +
        `<p>${button(dash, "Start setting up")}</p>` +
        // Named, not listed for their own sake: someone who signed up for
        // receipts has no idea the newsletter half exists, and vice versa —
        // and the whole pitch is that they no longer need two tools.
        `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0;font-size:13px;color:#3d3832;background:#fbf6ea;border-radius:16px;padding:6px 14px">` +
        `<tr><td style="padding:7px 0"><span style="display:inline-block;width:7px;height:7px;border-radius:9px;background:#f2b530;margin-right:9px;vertical-align:middle"></span><strong>Receipts and alerts</strong> — the mail your site sends when someone buys, resets a password, or places an order.</td></tr>` +
        `<tr><td style="padding:7px 0"><span style="display:inline-block;width:7px;height:7px;border-radius:9px;background:#f2b530;margin-right:9px;vertical-align:middle"></span><strong>Newsletters and campaigns</strong> — write it once, send it to a list you actually own, see who opened it.</td></tr>` +
        `<tr><td style="padding:7px 0"><span style="display:inline-block;width:7px;height:7px;border-radius:9px;background:#f2b530;margin-right:9px;vertical-align:middle"></span><strong>A design studio</strong> — build the email by dragging, not by writing HTML.</td></tr>` +
        `<tr><td style="padding:7px 0"><span style="display:inline-block;width:7px;height:7px;border-radius:9px;background:#f2b530;margin-right:9px;vertical-align:middle"></span><strong>Replies come back to you</strong> — answers land in a shared inbox instead of a no-reply void.</td></tr>` +
        `<tr><td style="padding:7px 0"><span style="display:inline-block;width:7px;height:7px;border-radius:9px;background:#f2b530;margin-right:9px;vertical-align:middle"></span><strong>An assistant that does the work</strong> — ask it to draft a template, build a sequence, or explain a bounce.</td></tr>` +
        `</table>` +
        `<p style="${MUTED}">We'll walk you through the couple of things that ` +
        `matter first: who you're sending as, and who you're sending to. Nothing to install, and ` +
        `no code unless you want it.</p>` +
        `<p style="${MUTED};margin-top:20px">— The rootmail team</p>`,
      { title: "You’re set up.", accent: "Let’s send something." },
    ),
  };
}

export interface InvitationEmailOpts {
  orgName: string;
  inviterName?: string | null;
  acceptUrl: string;
  role: string;
}

export function invitationEmail(opts: InvitationEmailOpts): EmailContent {
  const whoText = opts.inviterName ? `${opts.inviterName} invited you` : "You've been invited";
  const whoHtml = opts.inviterName ? `${esc(opts.inviterName)} invited you` : "You've been invited";
  return {
    subject: `You're invited to join ${opts.orgName} on rootmail`,
    text:
      `${whoText} to join ${opts.orgName} on rootmail as ${opts.role}.\n\n` +
      `Accept your invitation:\n${opts.acceptUrl}\n\n` +
      `If you weren't expecting this, you can ignore this email.`,
    html: wrap(
      `<p>${whoHtml} to join <strong>${esc(opts.orgName)}</strong> on rootmail as ${esc(opts.role)}.</p>` +
        `<p>${button(opts.acceptUrl, "Accept invitation")}</p>` +
        `<p style="${MUTED}">Or paste this link:<br>${opts.acceptUrl}</p>` +
        `<p style="${MUTED}">If you weren't expecting this, you can ignore this email.</p>`,
      { title: `Join ${esc(opts.orgName)}`, accent: "on rootmail." },
    ),
  };
}

export function paymentFailedEmail(name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const billing = `${dashboardOrigin()}/billing`;
  return {
    subject: "Your rootmail payment didn't go through",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nWe couldn't process your latest rootmail payment. ` +
      `Please update your payment method to keep your plan active:\n${billing}\n\n` +
      `We'll retry automatically — if the card keeps failing, your plan may be paused.`,
    html: wrap(
      `<p>${hi}</p><p>We couldn't process your latest rootmail payment.</p>` +
        `<p>${button(billing, "Update payment method")}</p>` +
        `<p style="${MUTED}">We'll retry automatically — if it keeps failing, your plan may be paused.</p>`,
      { title: "Your payment", accent: "didn’t go through." },
    ),
  };
}

export function trialEndingEmail(name?: string | null, endsAt?: Date | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const billing = `${dashboardOrigin()}/billing`;
  const when = endsAt
    ? ` on ${endsAt.toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}`
    : " soon";
  return {
    subject: "Your rootmail trial is ending soon",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nYour rootmail free trial ends${when}. ` +
      `Add a payment method to keep your plan without interruption:\n${billing}`,
    html: wrap(
      `<p>${hi}</p><p>Your rootmail free trial ends${when}.</p>` +
        `<p>${button(billing, "Manage billing")}</p>` +
        `<p style="${MUTED}">Add a payment method to keep your plan without interruption.</p>`,
      { title: "Your trial", accent: "is ending soon." },
    ),
  };
}

/** A staff-authored announcement to a customer. The body is plain text (escaped +
 * paragraph-wrapped); a footer explains why they received it. */
export function announcementEmail(opts: {
  subject: string;
  body: string;
  recipientName?: string | null;
  unsubscribeUrl?: string;
}): EmailContent {
  const hi = opts.recipientName ? `Hi ${esc(opts.recipientName)},` : "Hi,";
  const hiText = opts.recipientName ? `Hi ${opts.recipientName},` : "Hi,";
  const bodyHtml = esc(opts.body)
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`)
    .join("");
  const unsubText = opts.unsubscribeUrl ? `\n\nUnsubscribe from announcements: ${opts.unsubscribeUrl}` : "";
  const unsubHtml = opts.unsubscribeUrl
    ? `<p style="color:#8c857b;font-size:12px">Don't want these? <a href="${opts.unsubscribeUrl}" style="color:#8c857b">Unsubscribe from announcements</a>.</p>`
    : "";
  return {
    subject: opts.subject,
    text: `${hiText}\n\n${opts.body}\n\n— The rootmail team\n\nYou're receiving this because you own a rootmail account.${unsubText}`,
    html: wrap(
      `<p>${hi}</p>${bodyHtml}` +
        `<p style="${MUTED};margin-top:20px">— The rootmail team</p>` +
        `<p style="color:#8c857b;font-size:12px">You're receiving this because you own a rootmail account.</p>` +
        unsubHtml,
      { title: esc(opts.subject) },
    ),
  };
}

export function passwordResetEmail(token: string, name?: string | null): EmailContent {
  const link = `${dashboardOrigin()}/reset-password?token=${encodeURIComponent(token)}`;
  const hi = name ? `Hi ${name},` : "Hi,";
  return {
    subject: "Reset your password",
    text: `${hi}\n\nReset your rootmail password:\n${link}\n\nThis link expires in 1 hour. If you didn't request this, you can ignore this email — your password won't change.`,
    html: wrap(
      `<p>${hi}</p><p>We received a request to reset your rootmail password.</p>` +
        `<p>${button(link, "Reset password")}</p>` +
        `<p style="${MUTED}">Or paste this link:<br>${link}</p>` +
        `<p style="${MUTED}">This link expires in 1 hour. If you didn't request this, ignore this email — your password won't change.</p>`,
      { title: "Reset your", accent: "password." },
    ),
  };
}

/** Sent after a successful payment — a branded receipt/confirmation, with a link to
 * the Stripe-hosted invoice when available. */
export function paymentSucceededEmail(
  name: string | null | undefined,
  opts: { amount?: string | null; invoiceUrl?: string | null } = {},
): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const billing = `${dashboardOrigin()}/billing`;
  const amt = opts.amount ? ` of ${opts.amount}` : "";
  return {
    subject: "Your rootmail payment was received",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nWe've received your rootmail payment${amt}. Thank you!\n` +
      `${opts.invoiceUrl ? `\nView your invoice: ${opts.invoiceUrl}\n` : ""}` +
      `\nManage your plan and invoices: ${billing}\n\n— The rootmail team`,
    html: wrap(
      `<p>${hi}</p><p>We've received your rootmail payment${esc(amt)}. Thank you!</p>` +
        (opts.invoiceUrl ? `<p>${button(opts.invoiceUrl, "View invoice")}</p>` : "") +
        `<p style="${MUTED}">Manage your plan and invoices in <a href="${billing}">billing</a>.</p>`,
      { title: "Payment received.", accent: "Thank you." },
    ),
  };
}

/**
 * Staff console password reset. Points at the staff console, never the
 * customer dashboard, and says plainly that it is for the internal console.
 */
export function staffPasswordResetEmail(link: string, name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  return {
    subject: "Reset your rootmail staff console password",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nSomeone asked to reset the password for your rootmail staff console account:\n${link}\n\n` +
      `The link works once and expires in 30 minutes. If you didn't ask for this, ignore this email — your password won't change.`,
    html: wrap(
      `<p>${hi}</p><p>Someone asked to reset the password for your rootmail staff console account.</p>` +
        `<p>${button(link, "Reset staff password")}</p>` +
        `<p style="${MUTED}">Or paste this link:<br>${link}</p>` +
        `<p style="${MUTED}">The link works once and expires in 30 minutes. If you didn't ask for this, ignore this email — your password won't change.</p>`,
      { title: "Reset your staff", accent: "password." },
    ),
  };
}

/** Sent after a staff password reset completes. */
export function staffPasswordChangedEmail(name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  return {
    subject: "Your rootmail staff console password was changed",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nYour rootmail staff console password was just reset, and every staff session you had was signed out.\n\n` +
      `If this wasn't you, tell another superadmin right away so they can deactivate the account.`,
    html: wrap(
      `<p>${hi}</p><p>Your rootmail staff console password was just reset, and every staff session you had was signed out.</p>` +
        `<p style="${MUTED}">If this wasn't you, tell another superadmin right away so they can deactivate the account.</p>`,
      { title: "Your staff password", accent: "was changed." },
    ),
  };
}

/** Security notice sent after a password is successfully changed. */
export function passwordChangedEmail(name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const login = `${dashboardOrigin()}/login`;
  return {
    subject: "Your rootmail password was changed",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nYour rootmail password was just changed. If this was you, no action is needed.\n\n` +
      `If you didn't do this, secure your account right away from ${login} and contact support.`,
    html: wrap(
      `<p>${hi}</p><p>Your rootmail password was just changed. If this was you, no action is needed.</p>` +
        `<p style="${MUTED}">If you didn't do this, <a href="${login}">secure your account</a> right away and contact support.</p>`,
      { title: "Your password", accent: "was changed." },
    ),
  };
}

/**
 * The invite a waitlist signup has been waiting for.
 *
 * The code is the whole payload, so it is large, selectable, and repeated in
 * the text part — people forward these, read them off a phone, and paste them
 * into a form on another device. It also says what a beta means, because
 * someone who signed up weeks ago has forgotten what they said yes to.
 */
export function betaInviteEmail(opts: {
  code: string;
  name?: string | null;
  signupUrl: string;
}): EmailContent {
  const hi = opts.name ? `Hi ${esc(opts.name)},` : "Hi,";
  const hiText = opts.name ? `Hi ${opts.name},` : "Hi,";
  const link = `${opts.signupUrl}?invite_code=${encodeURIComponent(opts.code)}`;
  return {
    subject: `You're in — your rootmail beta code`,
    text:
      `${hiText}\n\nYou asked for access to rootmail, and it's your turn.\n\n` +
      `Your invite code: ${opts.code}\n\n` +
      `Create your account: ${link}\n\n` +
      `Everything is unlocked while we're in beta — every feature, no plan, no card. ` +
      `In exchange we want to hear what's confusing, broken, or missing. Just reply to this email; ` +
      `it reaches a person.\n\n— The rootmail team`,
    html: wrap(
      `<p>${hi}</p>` +
        `<p>You asked for access to rootmail, and it's your turn.</p>` +
        `<p style="margin:24px 0;padding:18px 16px;background:#fbf6ea;border:1px dashed #e6c46e;border-radius:16px;text-align:center">` +
        `<span style="font-size:12px;color:#8a5a06;letter-spacing:.08em;text-transform:uppercase">Your invite code</span><br>` +
        `<span style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:26px;font-weight:700;letter-spacing:.06em;color:#181614">${esc(opts.code)}</span>` +
        `</p>` +
        `<p>${button(link, "Create your account")}</p>` +
        `<p style="${MUTED}">Every email your business sends — receipts and newsletters — finally in one place. Everything is unlocked while we're in beta: every feature, no plan, no card.</p>` +
        `<p style="${MUTED}">You are not testing a finished product — you are here to help finish it. ` +
        `rootmail is in a closed beta and rolling out slowly. Sending is capped, and the cap stays until our email ` +
        `provider approves us for production access. That is our constraint, not rootmail's.</p>` +
        `<p style="${MUTED}">So we want to hear what's confusing, broken, or missing. ` +
        `Just reply to this email — it reaches a person.</p>` +
        `<p style="${MUTED};margin-top:20px">— The rootmail team</p>`,
      { title: "You’re in.", accent: "Here’s your code." },
    ),
  };
}

/** Sent the moment a purchased dedicated IP is actually carrying mail. */
export function dedicatedIpReadyEmail(name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const link = `${dashboardOrigin()}/deliverability`;
  return {
    subject: "Your dedicated IP is live",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nYour dedicated IP is provisioned and your mail is now sending ` +
      `through it.\n\nAmazon warms new IPs gradually, so send volume ramps over the first couple of ` +
      `weeks — that is normal and it protects your reputation. Keep sending as usual.\n\n` +
      `See it here: ${link}\n\n— The rootmail team`,
    html: wrap(
      `<p>${hi}</p>` +
        `<p>Your dedicated IP is provisioned, and your mail is now sending through it.</p>` +
        `<p style="${MUTED}">New IPs are warmed gradually, so volume ramps over the first ` +
        `couple of weeks. That is deliberate — it is what stops a brand-new address looking like a spammer.</p>` +
        `<p>${button(link, "View deliverability")}</p>` +
        `<p style="${MUTED};margin-top:20px">— The rootmail team</p>`,
      { title: "Your dedicated IP", accent: "is live." },
    ),
  };
}

/** Sent when a customer's own reply subdomain starts receiving. */
export function replyDomainReadyEmail(domain: string, name?: string | null): EmailContent {
  const hi = name ? `Hi ${esc(name)},` : "Hi,";
  const link = `${dashboardOrigin()}/inbox`;
  return {
    subject: `Replies now come back to ${domain}`,
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nYour reply domain ${domain} is verified and live. From now on ` +
      `your emails reply to your own domain instead of ours, and the responses land in your rootmail ` +
      `inbox exactly as before.\n\nNothing else to do — your next send uses it automatically.\n\n` +
      `Your inbox: ${link}\n\n— The rootmail team`,
    html: wrap(
      `<p>${hi}</p>` +
        `<p>Your reply domain <strong>${esc(domain)}</strong> is verified and live. Your emails now reply to ` +
        `your own domain instead of ours, and responses land in your rootmail inbox exactly as before.</p>` +
        `<p style="${MUTED}">Nothing else to do — your next send uses it automatically.</p>` +
        `<p>${button(link, "Open your inbox")}</p>` +
        `<p style="${MUTED};margin-top:20px">— The rootmail team</p>`,
      { title: "Replies now come back to", accent: esc(domain) },
    ),
  };
}
