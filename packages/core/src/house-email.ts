// The one frame every email rootmail itself sends is drawn in.

/**
 * The house style for the mail rootmail itself sends: the same ink pill as the
 * product's primary button, on the same warm white, with the brass mark. Inline
 * styles and a table frame only, because mail clients strip <style> and most
 * layout CSS. Text versions are unchanged and stay the source of truth.
 */
export function houseButton(href: string, label: string): string {
  return `<a href="${href}" style="display:inline-block;padding:13px 24px;background:#181614;color:#fbfaf7;border-radius:999px;text-decoration:none;font-weight:600;font-size:15px;box-shadow:0 1px 0 rgba(0,0,0,.08)">${label}</a>`;
}

/** Quiet text: the warm grey the product uses for secondary copy. */
export const HOUSE_MUTED = "color:#6f685f;font-size:13px";

/**
 * A headline in the product's voice: Geist-weight sans with one Instrument
 * Serif italic accent. Mail clients fall back to Georgia for the accent, which
 * keeps the same shape.
 */
export interface HouseHead {
  title: string;
  accent?: string;
}

export function houseMail(inner: string, head?: HouseHead): string {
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
export function houseEsc(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string,
  );
}


type Row = { label: string; detail?: string; value: string; strong?: boolean };

/** Rows on a warm panel, such as the lines of a bill. Labels are escaped here. */
export function houseRows(rows: Row[]): string {
  const cell = (r: Row, i: number) => {
    const pad = `padding:${i === 0 ? 14 : 5}px 0 ${i === rows.length - 1 ? 14 : 5}px`;
    const size = r.strong ? "font-size:17px;font-weight:600" : "font-size:14px";
    return (
      `<tr><td style="${pad};${size};color:#181614">${houseEsc(r.label)}` +
      (r.detail ? ` <span style="color:#6f685f">${houseEsc(r.detail)}</span>` : "") +
      `</td><td align="right" style="${pad};${size};color:#181614;white-space:nowrap;padding-left:16px;vertical-align:top">${houseEsc(r.value)}</td></tr>`
    );
  };
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background:#fbf6ea;border-radius:16px;border-collapse:separate"><tr><td style="padding:0 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows.map(cell).join("")}</table></td></tr></table>`;
}

/** How much of something is used, drawn as one bar with its count above it. */
export function houseMeter(m: { used: number; allowed: number; unit: string }): string {
  const pct = Math.max(2, Math.min(100, Math.round((m.used / Math.max(1, m.allowed)) * 100)));
  const n = (x: number) => x.toLocaleString("en-US");
  const bar = (width: number, colour: string) =>
    `<td width="${width}%" style="height:10px;line-height:10px;font-size:0;background:${colour};border-radius:999px">&nbsp;</td>`;
  return (
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:20px 0;background:#fbf6ea;border-radius:16px;border-collapse:separate"><tr><td style="padding:16px 18px 18px">` +
    `<p style="margin:0 0 12px;color:#6f685f;font-size:14px"><span style="font-size:26px;font-weight:600;letter-spacing:-.02em;color:#181614">${n(m.used)}</span> of ${n(m.allowed)} ${houseEsc(m.unit)}</p>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ebe4d7;border-radius:999px;border-collapse:separate"><tr>${bar(pct, "#f2b530")}${pct < 100 ? `<td width="${100 - pct}%" style="font-size:0">&nbsp;</td>` : ""}</tr></table>` +
    `</td></tr></table>`
  );
}
