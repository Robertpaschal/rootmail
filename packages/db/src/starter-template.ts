// The starter template every rootmail workspace begins with.
//
// It lives here, in packages/db, rather than beside the signup flow because
// TWO paths create workspaces: provisionAccount() for customers, and
// ensureInternalOrg() for rootmail's own. Only the first seeded it, so
// rootmail's own studio opened empty while every customer's opened with
// something to edit — a small break in "we use exactly what users use",
// and the kind that only shows up when you actually look at your own account.

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * The template every new account opens with, in our colours and already saying
 * the account's own name. The only things left to fill are the two the docs'
 * first template send passes, so that request works as it's printed.
 */
export function starterTemplate(accountName: string) {
  // Their name is typed by a person, and {{ in it would be read as a placeholder.
  const product = accountName.replace(/[{}]/g, "").trim() || "us";
  const why = `You're receiving this because you signed up for ${product}.`;
  return {
    name: "Welcome",
    slug: "welcome",
    type: "transactional" as const,
    subject: `Welcome to ${product}, {{name}}`,
    html:
      `<!doctype html><html><body style="margin:0;background:#f7f5f0;">` +
      `<table width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5f0;"><tr><td align="center" style="padding:32px 16px;">` +
      `<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:22px;font-family:${SANS};"><tr><td style="padding:32px;">` +
      `<h1 style="margin:0 0 12px;font-size:24px;letter-spacing:-.02em;color:#181614;">Welcome, {{name}}</h1>` +
      `<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#3a352f;">Thanks for joining ${esc(product)}. We're glad you're here.</p>` +
      `<table cellpadding="0" cellspacing="0" style="margin:0 0 16px;"><tr><td style="border-radius:999px;background:#181614;"><a href="{{action_url}}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#fbfaf7;text-decoration:none;">Get started</a></td></tr></table>` +
      `<p style="margin:28px 0 0;font-size:12px;color:#7a746c;">${esc(why)} <a href="{{unsubscribe_url}}" style="color:#7a746c;">Unsubscribe</a>.</p>` +
      `</td></tr></table></td></tr></table></body></html>`,
    text: `Welcome, {{name}}\n\nThanks for joining ${product}. We're glad you're here.\nGet started: {{action_url}}\n\nUnsubscribe: {{unsubscribe_url}}`,
    blocks: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Welcome, {{name}}" }] },
        { type: "paragraph", content: [{ type: "text", text: `Thanks for joining ${product}. We're glad you're here.` }] },
        { type: "button", attrs: { label: "Get started", href: "{{action_url}}", bg: "#181614" } },
        { type: "footer", attrs: { text: why, showUnsubscribe: true } },
      ],
    } as Record<string, unknown>,
    variablesSchema: { name: "string", action_url: "string (url)" } as Record<string, unknown>,
  };
}
