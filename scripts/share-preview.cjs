#!/usr/bin/env node
/*
 * How a Rootmail link looks when it's shared, at phone size: for each page,
 * today's live card beside the new one, each drawn as a link preview in a
 * chat (the large image, the title and the domain under it), 390pt wide.
 * Reads og:image, og:title and og:description from each page's HTML, the
 * same way a chat app does. Run by ui-screens.yml; the live column reads the
 * production sites, the new column the local stack.
 */
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const LOCAL = { marketing: process.env.MARKETING_URL, developers: process.env.DEVELOPERS_URL, dashboard: process.env.DASHBOARD_URL };
const LIVE = { marketing: "https://rootmail.io", developers: "https://developers.rootmail.io", dashboard: "https://app.rootmail.io" };
const PAGES = [
  ["marketing", "/"], ["marketing", "/pricing"], ["marketing", "/beta"], ["marketing", "/about"], ["marketing", "/check"],
  ["marketing", "/changelog"], ["marketing", "/blog"], ["marketing", "/careers"], ["marketing", "/contact"], ["marketing", "/legal/privacy"],
  ["developers", "/"], ["developers", "/docs"], ["developers", "/docs/messages"], ["developers", "/docs/webhooks"],
  ["dashboard", "/signup"], ["dashboard", "/login"],
];
const OUT = path.join(process.env.OUT || "ui-screens", "share");

async function meta(page, url) {
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    return await page.evaluate(() => {
      const m = (p) => document.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute("content") || "";
      return { image: m("og:image") || m("twitter:image"), title: m("og:title") || document.title, desc: m("og:description") || m("description") };
    });
  } catch (e) {
    return { image: "", title: "", desc: "", error: String(e).slice(0, 80) };
  }
}

async function dataUrl(ctx, src, base) {
  if (!src) return "";
  try {
    const abs = new URL(src, base).toString();
    // Local cards are served from the stack even when metadataBase points at production.
    const local = abs.replace(/^https:\/\/(app\.|developers\.)?rootmail\.io/, (m, sub) => (sub === "app." ? LOCAL.dashboard : sub === "developers." ? LOCAL.developers : LOCAL.marketing));
    const r = await ctx.request.get(base.startsWith("http://localhost") ? local : abs, { timeout: 30000 });
    if (!r.ok()) return "";
    return `data:${r.headers()["content-type"] || "image/png"};base64,${(await r.body()).toString("base64")}`;
  } catch {
    return "";
  }
}

const bubble = (m, img, domain) => `
  <div class="b">${img ? `<img src="${img}">` : `<div class="none">No card: shows as bare text</div>`}
    <div class="t"><b>${(m.title || "").replace(/</g, "&lt;")}</b><span>${domain}</span></div></div>`;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const rows = [];
  for (const [site, route] of PAGES) {
    const liveUrl = LIVE[site] + route;
    const newUrl = LOCAL[site] + route;
    const live = await meta(page, liveUrl);
    const next = await meta(page, newUrl);
    const domain = new URL(liveUrl).host + (route === "/" ? "" : route);
    rows.push(`<section><h2>${domain}</h2><div class="pair">
      <figure><figcaption>Live today</figcaption>${bubble(live, await dataUrl(ctx, live.image, liveUrl), domain)}</figure>
      <figure><figcaption>New</figcaption>${bubble(next, await dataUrl(ctx, next.image, newUrl), domain)}</figure></div></section>`);
  }
  const html = `<style>
    body{margin:0;padding:24px;background:#000;color:#ddd;font:15px -apple-system,system-ui;}
    section{margin:0 0 28px}h2{font-size:14px;color:#999;margin:0 0 8px}
    .pair{display:grid;grid-template-columns:390px 390px;gap:28px}figure{margin:0}figcaption{font-size:12px;color:#888;margin-bottom:6px}
    .b{width:300px;margin-left:auto;border-radius:18px;overflow:hidden;background:#262628}
    .b img{display:block;width:100%;aspect-ratio:1.91/1;object-fit:cover}
    .none{display:grid;place-items:center;aspect-ratio:1.91/1;color:#888;font-size:13px;background:#1b1b1d}
    .t{padding:9px 12px 11px;display:grid;gap:2px}.t b{font-size:14px;color:#f2f2f2;font-weight:600;line-height:1.25}.t span{font-size:12.5px;color:#8e8e93}
  </style>${rows.join("")}`;
  await page.setViewportSize({ width: 900, height: 900 });
  await page.setContent(html, { waitUntil: "load" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "share-cards.png"), fullPage: true });
  await browser.close();
  console.log(`share previews: ${rows.length} pages`);
})().catch((e) => {
  console.error(e);
  process.exit(0);
});
