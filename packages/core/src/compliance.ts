function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const FOOTER_GREY = "#7a746c";

/** The font the email itself is set in: the first one it names, if it's one we can repeat as it stands. */
function fontOf(html: string): string {
  const named = /font-family\s*:\s*([^;"}]+)/i.exec(html)?.[1]?.trim();
  return named && /^[\w\s,'-]+$/.test(named) ? named : SANS;
}

/**
 * Put a footer in the email: inside the body, under everything else, in the email's
 * own font. After </html> a mail client sets it in Times, hard against the left edge.
 */
export function addFooter(html: string, inner: string): string {
  const block =
    `<div style="max-width:600px;margin:0 auto;padding:16px 24px;text-align:center;font-family:${fontOf(html)};` +
    `font-size:12px;line-height:1.6;color:${FOOTER_GREY}">${inner}</div>`;
  const end = html.search(/<\/body\s*>(?![\s\S]*<\/body\s*>)/i);
  return end < 0 ? `${html}\n${block}` : `${html.slice(0, end)}${block}${html.slice(end)}`;
}

/**
 * Append a CAN-SPAM compliance footer (the sender's physical postal address + an
 * unsubscribe link) to a rendered email.
 *
 * Call this for marketing/sales mail ONLY (transactional is exempt), and BEFORE
 * computing the content hash — so the Layer-3 proof bundle matches exactly what
 * the recipient receives. Transactional sends and replies skip it.
 */
export function appendComplianceFooter(
  content: { html: string; text: string },
  opts: { postalAddress?: string | null; unsubscribeUrl: string },
): { html: string; text: string } {
  const addr = opts.postalAddress?.trim() ?? "";
  // A template that already has the link doesn't need a second one under it.
  const token = opts.unsubscribeUrl.slice(opts.unsubscribeUrl.indexOf("=") + 1);
  const has = (part: string) => token.length > 0 && part.includes(token);
  const htmlLines = [
    ...(addr ? [escapeHtml(addr).replace(/\n/g, "<br/>")] : []),
    ...(has(content.html) ? [] : [`<a href="${opts.unsubscribeUrl}" style="color:${FOOTER_GREY}">Unsubscribe</a>`]),
  ];
  const textLines = [...(addr ? [addr] : []), ...(has(content.text) ? [] : [`Unsubscribe: ${opts.unsubscribeUrl}`])];
  return {
    html: htmlLines.length ? addFooter(content.html, htmlLines.join("<br/>")) : content.html,
    text: textLines.length ? `${content.text}\n\n--\n${textLines.join("\n")}` : content.text,
  };
}
