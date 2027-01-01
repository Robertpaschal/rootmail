// Minimal, self-contained HTML for the public pages a recipient lands on
// (unsubscribe, confirm a signup, view in browser). No app shell: these render in
// a stranger's browser, in the same look as the mail and the sign-up page.

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** `accent` is the end of the title, set in the house serif italic. */
export function unsubPage(title: string, bodyHtml: string, accent?: string): string {
  const heading = escapeHtml(title) + (accent ? ` <em>${escapeHtml(accent)}</em>` : "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(accent ? `${title} ${accent}` : title)}</title><style>
body{margin:0;min-height:100vh;box-sizing:border-box;display:grid;place-items:center;padding:40px 16px;background:#f7f5f0;color:#181614;font-family:Geist,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased}
.card{box-sizing:border-box;width:100%;max-width:440px;background:#fff;border-radius:28px;padding:36px 32px 34px;box-shadow:0 1px 2px rgba(24,22,20,.04),0 18px 44px -20px rgba(24,22,20,.18)}
h1{margin:0;font-size:28px;line-height:1.12;font-weight:600;letter-spacing:-.03em;text-wrap:balance}
h1 em{font-family:'Instrument Serif',Georgia,'Times New Roman',serif;font-weight:400;letter-spacing:0;color:#8a5a06}
p{margin:14px 0 0;font-size:15px;line-height:1.6;color:#5f5950;overflow-wrap:anywhere}p strong{color:#181614;font-weight:600}
.btn{display:inline-block;margin-top:10px;padding:13px 24px;background:#181614;color:#fbfaf7;border-radius:999px;text-decoration:none;font-weight:600;font-size:15px}
.btn:hover{background:#332e29}.btn:focus-visible{outline:3px solid #f2b530;outline-offset:3px}
</style></head><body><main class="card"><h1>${heading}</h1>${bodyHtml}</main></body></html>`;
}
