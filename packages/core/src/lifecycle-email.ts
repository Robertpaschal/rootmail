import { env } from "./env";
import { HOUSE_MUTED, houseButton, houseEsc, houseMail } from "./house-email";
import type { SystemMailJob } from "./queue";

// Lifecycle email bodies (moved verbatim from apps/worker/src/lifecycle.ts) so the
// worker's daily sweep and the staff-only preview send build byte-identical mail.

export function lifecycleDashboardUrl(): string {
  return (env.DASHBOARD_URL ?? "http://localhost:3001").replace(/\/$/, "");
}
/**
 * The win-back email. Marketing, and genuinely so: this one is a pitch, fully
 * gated and unsubscribable like a customer's own marketing. It ends "Just reply
 * to this email"; with no explicit Reply-To the reply goes to the capture
 * address and lands in the Replies inbox (pre-#26 behaviour).
 */
export function winBackJob(owner: { email: string; name: string | null }): SystemMailJob {
  const mail = winBackEmail(owner.name);
  return {
    to: owner.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    cls: "marketing",
  };
}

export function winBackEmail(name: string | null) {
  const hi = name ? `Hi ${houseEsc(name)},` : "Hi,";
  const d = lifecycleDashboardUrl();
  return {
    subject: "We miss you at rootmail",
    text:
      `${name ? `Hi ${name},` : "Hi,"}\n\nIt's been a while since you sent with rootmail. Your account is ready ` +
      `when you are. Jump back in:\n${d}\n\nNeed a hand getting going again? Just reply to this email.`,
    html: houseMail(
      `<p>${hi}</p><p>It's been a while since you sent with rootmail. Your account's ready when you are.</p>` +
        `<p>${houseButton(d, "Open your dashboard")}</p>` +
        `<p style="${HOUSE_MUTED}">Need a hand getting going again? Just reply to this email.</p>`,
      { title: "Your account is here", accent: "when you are." },
    ),
  };
}
