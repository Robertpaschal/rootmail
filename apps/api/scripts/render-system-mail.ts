/**
 * Writes every email rootmail itself sends (verification, welcome, invites,
 * billing, security notices) to HTML files, so the UI screens workflow can
 * picture them at phone and desktop width. Sample values only; nothing is sent.
 *
 *   pnpm --filter @rootmail/api exec tsx scripts/render-system-mail.ts <out-dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as plan from "@rootmail/core";
import * as m from "../src/lib/emails";

const out = process.argv[2] ?? "system-mail";
mkdirSync(out, { recursive: true });

const samples: Record<string, ReturnType<typeof m.verificationEmail>> = {
  "01-verification": m.verificationEmail("sample-token", "Ada"),
  "02-welcome": m.welcomeEmail("Ada"),
  "03-beta-invite": m.betaInviteEmail({ code: "RM-7K2Q-PX", name: "Ada", signupUrl: "https://app.rootmail.io/signup" }),
  "04-invitation": m.invitationEmail({ orgName: "Harbour Clinic", inviterName: "Sam Reyes", acceptUrl: "https://app.rootmail.io/invite/sample", role: "member" }),
  "05-password-reset": m.passwordResetEmail("sample-token", "Ada"),
  "06-password-changed": m.passwordChangedEmail("Ada"),
  "07-receipt": plan.receiptEmail("Ada", { cents: 9000, currency: "usd", invoiceUrl: "https://example.com/invoice" }),
  "08-payment-failed": plan.paymentFailedEmail("Ada", { notice: 1, freeOn: new Date("2027-01-12") }),
  "09-reply-domain-ready": m.replyDomainReadyEmail("reply.harbourclinic.com", "Ada"),
  "10-emails-limit": plan.limitWarningEmail("Ada", { meter: "emails", mark: 80, used: 20140, allowed: 25000, paid: true, canPassEmails: true }),
  "11-plan-changed": plan.planChangedEmail("Ada", {
    lines: plan.billLines({ blocks: 6, people: 5000, clients: 14 }),
    cents: plan.monthlyCents({ blocks: 6, people: 5000, clients: 14 }),
    interval: "month",
    startsOn: null,
  }),
  "12-plan-ending": plan.planEndingEmail("Ada", { endsOn: new Date("2027-01-12") }),
  "13-back-to-free": plan.backToFreeEmail("Ada", { why: "late", clients: 11, members: 1 }),
  "14-win-back": plan.winBackEmail("Ada"),
};

for (const [name, mail] of Object.entries(samples)) {
  writeFileSync(
    join(out, `${name}.html`),
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${mail.subject}</title></head><body style="margin:0">${mail.html}</body></html>`,
  );
}
console.log(`${Object.keys(samples).length} emails written to ${out}`);
