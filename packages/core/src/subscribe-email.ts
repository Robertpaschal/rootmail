import { houseEsc } from "./house-email";

/**
 * "Confirm your subscription", in the sender's name. The API sends it when
 * someone signs up and the worker sends it later for anyone it couldn't reach.
 * Braces go, because the worker reads what it sends as a template.
 */
export function subscribeConfirmEmail(p: { orgName: string; audienceName: string; confirmUrl: string }): { subject: string; html: string; text: string } {
  const [org, audience] = [p.orgName, p.audienceName].map((s) => s.replace(/[{}]/g, "").trim()) as [string, string];
  return {
    subject: `Confirm your subscription to ${org}`,
    html:
      `<div style="background:#f7f5f0;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#181614">` +
      `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:22px;padding:30px 28px">` +
      `<p style="margin:0 0 6px;font-size:14px;color:#6f685f">${houseEsc(org)}</p>` +
      `<h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;letter-spacing:-.02em">Confirm your subscription</h1>` +
      `<p style="margin:0 0 22px;font-size:15px;line-height:1.6">You, or someone using this address, asked to join <strong>${houseEsc(audience)}</strong>. Press the button to confirm, or ignore this email and nothing happens.</p>` +
      `<a href="${p.confirmUrl}" style="display:inline-block;background:#181614;color:#fbfaf7;padding:13px 24px;border-radius:999px;text-decoration:none;font-weight:600;font-size:15px">Confirm subscription</a>` +
      `<p style="margin:26px 0 0;font-size:12px;line-height:1.5;color:#7a746c">Sent by ${houseEsc(org)} with rootmail.</p>` +
      `</div></div>`,
    text: `${org}\n\nYou, or someone using this address, asked to join ${audience}. Confirm here, or ignore this email and nothing happens:\n${p.confirmUrl}\n\nSent by ${org} with rootmail.`,
  };
}
