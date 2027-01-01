#!/usr/bin/env node
/*
 * Film the shared footer's paper planes on a phone (WebKit, touch) and on a
 * desktop: scroll down to the footer, let planes fly and land, then tap the
 * empty sheet to throw planes, tap a plane to send it looping, and (desktop)
 * sweep the pointer through them. Also saves the reduced-motion still.
 * FOOTER_PAGES="marketing:/pricing,developers:/". Run by ui-screens.yml.
 */
const fs = require("fs");
const path = require("path");
const { webkit } = require("playwright");

const BASES = { marketing: process.env.MARKETING_URL, developers: process.env.DEVELOPERS_URL };
const PAGES = (process.env.FOOTER_PAGES || "marketing:/pricing,developers:/").split(",").map((p) => p.split(":"));
const OUT = path.join(process.env.OUT || "ui-screens", "footer");
fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function film(site, route, kind, theme) {
  const phone = kind === "phone";
  const size = phone ? { width: 402, height: 800 } : { width: 1440, height: 900 };
  const browser = await webkit.launch();
  try {
  const ctx = await browser.newContext({
    viewport: size,
    deviceScaleFactor: phone ? 2 : 1,
    isMobile: phone,
    hasTouch: phone,
    colorScheme: theme,
    recordVideo: { dir: OUT, size },
  });
  const page = await ctx.newPage();
  await page.goto(BASES[site] + route, { waitUntil: "load", timeout: 45000 });
  await page.evaluate(() => document.fonts && document.fonts.ready);
  // Glide down to the footer.
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  const start = Math.max(0, total - 1200);
  await page.evaluate((y) => scrollTo(0, y), start);
  for (let y = start; y <= total; y += 60) {
    await page.evaluate((v) => scrollTo(0, v), y);
    await wait(16);
  }
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await wait(7000);
  const sheet = await page.evaluate(() => {
    const r = document.querySelector("canvas[data-planes]").parentElement.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  const tap = async (x, y) => (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  // Throw three planes from empty parts of the sheet: points in view that
  // land on the footer itself, never on a link, a button or the page's bar.
  const spots = await page.evaluate(() => {
    const out = [];
    const W = innerWidth, H = innerHeight;
    for (let y = 120; y < H - 80 && out.length < 6; y += 37) {
      for (let x = 20; x < W - 20 && out.length < 6; x += 53) {
        const el = document.elementFromPoint(x, y);
        if (!el || !el.closest("footer") || el.closest("a,button,input,label,nav")) continue;
        if (out.some(([px, py]) => Math.hypot(px - x, py - y) < 120)) continue;
        out.push([x, y]);
      }
    }
    return out.slice(0, 3);
  });
  for (const [x, y] of spots) {
    await tap(x, y);
    await wait(900);
  }
  await wait(2500);
  // Tap a plane that is in view.
  for (let i = 0; i < 3; i++) {
    const hit = await page.evaluate(() => {
      const c = document.querySelector("canvas[data-planes]");
      const r = c.getBoundingClientRect();
      const free = (p) => {
        const el = document.elementFromPoint(r.left + p.x, r.top + p.y);
        return el && el.closest("footer") && !el.closest("a,button,input,label,nav");
      };
      const ps = (c.planes || []).filter((p) => r.top + p.y > 120 && r.top + p.y < innerHeight - 90 && p.x > 20 && p.x < r.width - 20 && free(p));
      const p = ps.find((q) => q.mode === "rest") || ps[0];
      return p ? { x: r.left + p.x, y: r.top + p.y } : null;
    });
    if (hit) await tap(hit.x, hit.y);
    await wait(1600);
  }
  if (!phone) {
    for (let i = 0; i <= 60; i++) {
      const vh = page.viewportSize().height;
      await page.mouse.move(sheet.x + (sheet.w * i) / 60, Math.min(vh - 120, Math.max(160, vh * 0.45 + Math.sin(i / 6) * 120)));
      await wait(40);
    }
  }
  await wait(6000);
  await page.screenshot({ path: path.join(OUT, `${site}-${kind}-${theme}.png`) });
  const video = page.video();
  await ctx.close();
  const name = path.join(OUT, `${site}${route.replace(/\//g, "_")}-${kind}-${theme}.webm`);
  if (video) fs.renameSync(await video.path(), name);
  // The still picture under reduced motion.
  const ctx2 = await browser.newContext({ viewport: size, deviceScaleFactor: phone ? 2 : 1, colorScheme: theme, reducedMotion: "reduce" });
  const p2 = await ctx2.newPage();
  await p2.goto(BASES[site] + route, { waitUntil: "load", timeout: 45000 });
  await p2.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await wait(1500);
  await p2.screenshot({ path: path.join(OUT, `${site}-${kind}-${theme}-reduced.png`) });
  } finally {
    await browser.close();
    // A take that failed leaves its raw recording under a random name; drop it.
    for (const f of fs.readdirSync(OUT)) if (/^page@/.test(f)) fs.rmSync(path.join(OUT, f));
  }
}

(async () => {
  const takes = (process.env.FOOTER_TAKES || "phone:dark,desktop:dark").split(",").map((t) => t.split(":"));
  for (const [site, route] of PAGES) {
    for (const [kind, theme] of takes) {
      const t0 = Date.now();
      try {
        await film(site, route, kind, theme);
      } catch (e) {
        console.log(`${site}${route} ${kind} ${theme}: ${e.message}`);
      }
      console.log(`${site}${route} ${kind} ${theme}: ${Math.round((Date.now() - t0) / 1000)}s`);
    }
  }
})();
