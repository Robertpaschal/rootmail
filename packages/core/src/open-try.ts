import { env } from "./env";

/**
 * Open try-out: anyone can create an account without an invite code.
 *
 * The closed beta had four steps before a stranger saw the product work: ask
 * for an invite, confirm with Amazon within 24 hours, wait for a batch, then
 * sign up with the code. Of 35 people invited that way, none got through.
 *
 * This switch opens ACCOUNT CREATION only. It does not open our sandboxed
 * sending account to strangers: an account created without a code is not a
 * beta tester (`is_beta` stays false), and while our SES account is in the
 * sandbox its sends on rootmail's own route are held to what that route can take
 * (`heldOnOurRoute` below). The sandbox workspace and its test recipients (the
 * SES simulator) work at once, and mail through a connected own provider is
 * never held.
 *
 * Off by default, like `BETA_INVITE_REQUIRED`: turning it on is a decision.
 */
export function openTryEnabled(): boolean {
  return String(env.OPEN_TRY ?? "").toLowerCase() === "true";
}

/** Which provider rootmail's own mail (verification, resets, receipts) leaves through. */
export function platformMailProvider(): "mock" | "ses" | "mailgun" | "sendgrid" {
  return env.PLATFORM_MAIL_PROVIDER ?? env.MAIL_PROVIDER;
}

/**
 * Is rootmail's OWN mail limited to recipients who confirmed with the provider?
 * True only while that mail leaves through our sandboxed SES account. With
 * PLATFORM_MAIL_PROVIDER=mailgun it is false even though customer mail on our
 * route is still sandboxed (that is ownRouteSandboxed below).
 */
export function platformMailSandboxed(): boolean {
  return platformMailProvider() === "ses" && env.SES_SANDBOX_MODE !== "false";
}

/** True while rootmail's own SES account only delivers to confirmed recipients. */
export function ownRouteSandboxed(): boolean {
  return env.MAIL_PROVIDER === "ses" && env.SES_SANDBOX_MODE !== "false";
}

/**
 * Is this account's mail through Rootmail's setup held to what the setup takes
 * today (ROOTMAIL_ROUTE_DAILY_CAP each, ROOTMAIL_ROUTE_SHARED_CAP together)?
 * Null = no.
 *
 * A tester always is. Anyone else is while our route is sandboxed AND open
 * try-out is on. The last condition matters: with the switch off, a non-beta
 * account can only be one created before the beta closed (or on a self-hosted
 * install), and its limits must not change underneath it. Our own account never
 * is: the shared number leaves room for it instead.
 */
export function heldOnOurRoute(org: { isBeta?: boolean | null; isInternal?: boolean | null }): "beta" | "open_try" | null {
  if (org.isInternal) return null;
  if (org.isBeta) return "beta";
  return openTryEnabled() && ownRouteSandboxed() ? "open_try" : null;
}
