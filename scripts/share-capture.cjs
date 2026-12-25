#!/usr/bin/env node
/*
 * Share cards photographed from the sites' real components. Each /share/<page>
 * route lays the page's own opening out in a 1200x630 frame; this opens it in
 * WebKit at exactly that size, in dark and light, and saves the picture. The
 * chosen picture is committed as that page's app/opengraph-image.png.
 *
 * It also draws a comparison sheet: today's live card beside the new ones, at
 * full size and at the size a chat shows a link preview, with the title and
 * domain under it as a chat app draws them. Run by ui-screens.yml.
 */
const fs = require("fs");
const path = require("path");
const { webkit } = require("playwright");

const LOCAL = { marketing: process.env.MARKETING_URL, developers: process.env.DEVELOPERS_URL };
const LIVE = { marketing: "https://rootmail.io", developers: "https://developers.rootmail.io" };
const CARDS = [
  { name: "home", site: "marketing", share: "/share/home", page: "/" },
  { name: "pricing", site: "marketing", share: "/share/pricing", page: "/pricing" },
  { name: "developers", site: "developers", share: "/share/home", page: "/" },
];
const OUT = path.join(process.env.OUT || "ui-screens", "share-cards");

async function shoot(browser, card, theme) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: "no-preference" });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem("theme", t); } catch {}
  }, theme);
  const page = await ctx.newPage();
  await page.goto(LOCAL[card.site] + card.share, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  // A page's opening that is taller than the card is scaled down to fit it.
  await page.evaluate(() => {
    const inner = document.querySelector(".share-fit-inner");
    if (inner) {
      const h = inner.getBoundingClientRect().height;
      const s = Math.min(1, 610 / h);
      inner.style.transform = `scale(${s})`;
      inner.style.transformOrigin = "center center";
    }
  });
  // Let the run card run and the light settle.
  await page.waitForTimeout(card.name === "home" ? 1500 : 5000);
  const file = path.join(OUT, `${card.name}-${theme}.png`);
  await page.locator("[data-share-frame]").screenshot({ path: file });
  await ctx.close();
  return file;
}

async function liveCard(ctx, card) {
  try {
    const page = await ctx.newPage();
    await page.goto(LIVE[card.site] + card.page, { waitUntil: "domcontentloaded", timeout: 30000 });
    const m = await page.evaluate(() => {
      const g = (p) => document.querySelector(`meta[property="${p}"], meta[name="${p}"]`)?.getAttribute("content") || "";
      return { image: g("og:image") || g("twitter:image"), title: g("og:title") || document.title };
    });
    await page.close();
    if (!m.image) return { ...m, data: "" };
    const r = await ctx.request.get(new URL(m.image, LIVE[card.site]).toString(), { timeout: 30000 });
    return { ...m, data: r.ok() ? `data:image/png;base64,${(await r.body()).toString("base64")}` : "" };
  } catch {
    return { image: "", title: "", data: "" };
  }
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await webkit.launch();
  const rows = [];
  const ctx = await browser.newContext();
  for (const card of CARDS) {
    const files = {};
    for (const theme of ["dark", "light"]) files[theme] = await shoot(browser, card, theme);
    const live = await liveCard(ctx, card);
    const img = (f) => `data:image/png;base64,${fs.readFileSync(f).toString("base64")}`;
    const domain = new URL(LIVE[card.site]).host;
    const bubble = (src, label) => `<figure><div class="chat"><img src="${src}"><b>${(live.title || card.name).replace(/</g, "&lt;")}</b><span>${domain}</span></div><figcaption>${label}</figcaption></figure>`;
    const big = (src, label) => `<figure><img class="big" src="${src}"><figcaption>${label}</figcaption></figure>`;
    rows.push(`<h2>${card.name}</h2>
      <div class="row">${live.data ? big(live.data, "Live today") : "<p>No live card read</p>"}${big(img(files.dark), "New, dark")}${big(img(files.light), "New, light")}</div>
      <div class="row small">${live.data ? bubble(live.data, "Live today, chat size") : ""}${bubble(img(files.dark), "New dark, chat size")}${bubble(img(files.light), "New light, chat size")}</div>`);
  }
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 1900, height: 900 });
  await page.setContent(`<style>
    body{margin:0;padding:24px;background:#eee;font:14px -apple-system,system-ui;color:#222}
    h2{margin:28px 0 10px;font-size:18px}.row{display:flex;gap:18px;align-items:flex-start;margin-bottom:14px}
    figure{margin:0}figcaption{margin-top:6px;color:#555}.big{width:600px;border-radius:10px;display:block}
    .chat{width:300px;background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 1px 3px #0002}
    .chat img{width:300px;display:block}.chat b{display:block;padding:8px 10px 0;font-size:13px}
    .chat span{display:block;padding:2px 10px 10px;color:#888;font-size:12px}
  </style>${rows.join("")}`);
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(OUT, "compare.png"), fullPage: true });
  await browser.close();
})();
