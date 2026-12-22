/**
 * Writes every email rootmail itself sends (verification, welcome, invites,
 * billing, security notices) to HTML files, so the UI screens workflow can
 * picture them at phone and desktop width. Sample values only; nothing is sent.
 *
 *   pnpm --filter @rootmail/api exec tsx scripts/render-system-mail.ts <out-dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
  "07-payment-succeeded": m.paymentSucceededEmail("Ada", { amount: "$12.00", invoiceUrl: "https://example.com/invoice" }),
  "08-payment-failed": m.paymentFailedEmail("Ada"),
  "09-reply-domain-ready": m.replyDomainReadyEmail("reply.harbourclinic.com", "Ada"),
};

for (const [name, mail] of Object.entries(samples)) {
  writeFileSync(
    join(out, `${name}.html`),
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${mail.subject}</title></head><body style="margin:0">${mail.html}</body></html>`,
  );
}
console.log(`${Object.keys(samples).length} emails written to ${out}`);
