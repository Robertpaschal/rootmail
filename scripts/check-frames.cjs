#!/usr/bin/env node
/*
 * Step through a page the way a thumb does, in WebKit (Safari's engine) at an
 * iPhone's width, and fail on anything a person would see as broken in ANY
 * frame, not just at the top:
 *   - text clipped by a box, or cut by a box's rounded corner;
 *   - a card (a rounded, filled box) with nothing visible in it;
 *   - a stray horizontal line: a thin uniform row of pixels unlike the rows
 *     just above and below it (the "no divider lines" rule, checked in pixels
 *     so pseudo-elements count too);
 *   - the page scrolling sideways;
 *   - text or a picture past the edge of its card, or clipped by a box that
 *     scrolls (lib/card-edges.cjs, shared with the screenshots);
 *   - a focus ring on <main> or any other tabindex="-1" target: a tap on an
 *     iPhone focuses <main>, and its ring is a full-width line between the
 *     last section and the footer. Frames are taken with focus on <main>.
 * Every page is stepped with Safari's toolbar shown (402x720) and collapsed
 * (402x800), light and dark, a frame every 140px, plus a pass that flips the
 * toolbar mid-scroll. Frames are saved as contact sheets, and one smooth
 * full-length recording is made per page. Run by ui-screens.yml.
 *
 * FRAME_PAGES="developers:/,marketing:/pricing" picks the pages that fail the
 * build. COMPARE_PAGES are only filmed and sheeted, for side-by-side review.
 */
const fs = require("fs");
const path = require("path");
const { webkit } = require("playwright");
const { PNG } = require("pngjs");
const { cardEdges } = require("./lib/card-edges.cjs");

const BASES = { marketing: process.env.MARKETING_URL, developers: process.env.DEVELOPERS_URL };
const parse = (s) => (s || "").split(",").filter(Boolean).map((p) => p.split(":"));
const CHECK = parse(process.env.FRAME_PAGES || "developers:/");
const COMPARE = parse(process.env.COMPARE_PAGES ?? "marketing:/");
const OUT = path.join(process.env.OUT || "ui-screens", "frames");
const STEP = 140;
const W = 402;
const PASSES = [
  { name: "toolbar-shown", h: 720 },
  { name: "toolbar-hidden", h: 800 },
];

function domChecks() {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const out = [];
  if (document.documentElement.scrollWidth > vw + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
  const visible = (el) => {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.15) return false;
    }
    return true;
  };
  const inView = (r) => r.bottom > 0 && r.top < vh && r.width > 0 && r.height > 0;
  const name = (el) => (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : el.tagName.toLowerCase());
  const radiusOf = (cs) => parseFloat(cs.borderTopLeftRadius) || 0;
  const outsideCorner = (x, y, b, r) => {
    // Is point (x,y) inside box b's bounding rect but outside its rounded corner?
    const corners = [
      [b.left + r, b.top + r, x < b.left + r && y < b.top + r],
      [b.right - r, b.top + r, x > b.right - r && y < b.top + r],
      [b.left + r, b.bottom - r, x < b.left + r && y > b.bottom - r],
      [b.right - r, b.bottom - r, x > b.right - r && y > b.bottom - r],
    ];
    return corners.some(([cx, cy, inZone]) => inZone && Math.hypot(x - cx, y - cy) > r + 0.5);
  };

  // 1. Clipped text.
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    const txt = t.textContent.trim();
    if (!txt || !t.parentElement || seen.size > 4000) continue;
    const el = t.parentElement;
    if (el.closest("[aria-hidden=true], [data-fold], script, style, noscript")) continue;
    if (!visible(el)) continue;
    const range = document.createRange();
    range.selectNodeContents(t);
    for (const r of range.getClientRects()) {
      if (!inView(r) || r.width < 2) continue;
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const cs = getComputedStyle(a);
        if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
        if (cs.overflowX === "auto" || cs.overflowX === "scroll" || cs.overflowY === "auto" || cs.overflowY === "scroll") break;
        const b = a.getBoundingClientRect();
        const rad = Math.min(radiusOf(cs), b.width / 2, b.height / 2);
        const pts = [[r.left + 1, r.top + 1], [r.right - 1, r.top + 1], [r.left + 1, r.bottom - 1], [r.right - 1, r.bottom - 1]];
        const cut = r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1 || (rad > 4 && pts.some(([x, y]) => outsideCorner(x, y, b, rad)));
        if (cut) {
          const key = txt.slice(0, 30) + name(a);
          if (!seen.has(key)) out.push(`text "${txt.slice(0, 36)}" is cut by ${name(a)}`);
          seen.add(key);
        }
      }
    }
  }

  // 2. Empty cards.
  for (const el of document.querySelectorAll("body *")) {
    const cs = getComputedStyle(el);
    if (radiusOf(cs) < 12) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 96 || r.width < 160 || !inView(r) || r.top < 0 || r.bottom > vh) continue;
    const bg = cs.backgroundColor.match(/[\d.]+/g);
    const filled = (bg && (bg.length < 4 || Number(bg[3]) > 0.03)) || cs.backgroundImage !== "none" || cs.boxShadow !== "none";
    if (!filled || !visible(el) || el.closest("[aria-hidden=true]")) continue;
    if (el.matches("footer, section, main, header, .slab, .head-sheet, [class*=ground-], input, textarea, select")) continue;
    let content = false;
    for (const c of el.querySelectorAll("*")) {
      const cr = c.getBoundingClientRect();
      if (!cr.width || !cr.height || cr.bottom < 0 || cr.top > vh) continue;
      if ((c.matches("img, svg, canvas, video, input, textarea") || [...c.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) && visible(c)) {
        content = true;
        break;
      }
    }
    if (!content) out.push(`empty card ${name(el)} (${Math.round(r.width)}x${Math.round(r.height)})`);
  }
  return out;
}

function strayLines(buf, dsf) {
  const png = PNG.sync.read(buf);
  const { width, height, data } = png;
  const at = (x, y) => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const rowInfo = (y) => {
    const samples = [];
    for (let x = 0; x < width; x += 3) samples.push(at(x, y));
    const mid = samples[Math.floor(samples.length / 2)];
    const share = samples.filter((p) => dist(p, mid) < 24).length / samples.length;
    return { c: mid, share };
  };
  const rows = [];
  for (let y = 0; y < height; y++) rows.push(rowInfo(y));
  const found = [];
  const gap = Math.round(4 * dsf);
  // The header island lives in the top 76pt; its own edge is not a divider.
  for (let y = Math.max(gap, Math.round(76 * dsf)); y < height - gap; y++) {
    const r = rows[y];
    if (r.share < 0.85) continue;
    const up = rows[y - gap];
    const down = rows[y + gap];
    if (dist(r.c, up.c) > 45 && dist(r.c, down.c) > 45 && up.share > 0.6 && down.share > 0.6) {
      found.push(`stray line at y=${Math.round(y / dsf)} (rgb ${r.c.join(",")})`);
      y += gap * 2;
    }
  }
  return found;
}

async function sheet(browser, frames, title, file) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const cells = frames
    .map((f) => `<figure><img src="data:image/jpeg;base64,${f.jpg.toString("base64")}"><figcaption>${f.label}${f.bad ? " · " + f.bad : ""}</figcaption></figure>`)
    .join("");
  await page.setContent(`<style>body{margin:0;padding:16px;font:12px system-ui;background:#222;color:#eee}h1{font-size:15px}
    .g{display:grid;grid-template-columns:repeat(8,1fr);gap:10px}figure{margin:0}img{width:100%;display:block;border-radius:6px}
    figcaption{margin-top:3px;color:#bbb}</style><h1>${title}</h1><div class="g">${cells}</div>`);
  await page.waitForTimeout(300);
  await page.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 70 });
  await page.close();
}

async function stepPage(browser, site, route, theme, pass, opts) {
  const base = BASES[site];
  const ctx = await browser.newContext({
    viewport: { width: W, height: pass.h },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: theme,
    reducedMotion: "no-preference",
  });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem("theme", t); } catch {}
  }, theme);
  const page = await ctx.newPage();
  await page.goto(base + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  // Put focus where a tap on the page or the skip link puts it (<main>), with
  // the keyboard as the last input so the browser shows a ring if one is
  // styled. A ring on <main> is a full-width line between sections, so the
  // frames below must be taken with focus there.
  const ringProblems = [];
  if (opts.check) {
    await page.keyboard.press("Shift");
    const wide = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('[tabindex="-1"], main')) {
        if (!(el instanceof HTMLElement)) continue;
        el.focus({ preventScroll: true });
        const cs = getComputedStyle(el);
        const w = el.getBoundingClientRect().width;
        if (document.activeElement === el && cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0 && w > innerWidth * 0.8)
          out.push(`focus ring on <${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}> draws a line across the page`);
      }
      document.getElementById("main-content")?.focus({ preventScroll: true });
      return out;
    });
    ringProblems.push(...wide);
  }
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const frames = [];
  const problems = ringProblems.map((f) => `${site}${route} ${theme} ${pass.name}: ${f}`);
  let flip = false;
  for (let y = 0; y <= total; y += opts.step) {
    if (opts.flip && y > total * 0.25 && !flip) {
      flip = true;
      await page.setViewportSize({ width: W, height: pass.h === 720 ? 800 : 720 });
    }
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(160);
    const png = await page.screenshot({ type: "png" });
    const found = opts.check ? [...(await page.evaluate(domChecks)), ...(await page.evaluate(cardEdges, true)), ...strayLines(png, 2)] : [];
    const jpg = await page.screenshot({ type: "jpeg", quality: 55, scale: "css" });
    frames.push({ jpg, label: `y ${y}`, bad: found.length ? found.length + " issue(s)" : "" });
    for (const f of found) problems.push(`${site}${route} ${theme} ${pass.name}${opts.flip ? "+flip" : ""} y=${y}: ${f}`);
  }
  await ctx.close();
  return { frames, problems };
}

async function film(browser, site, route, theme, file) {
  const dir = path.dirname(file);
  const ctx = await browser.newContext({
    viewport: { width: W, height: 800 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: theme,
    recordVideo: { dir, size: { width: W * 2, height: 1600 } },
  });
  await ctx.addInitScript((t) => {
    try { localStorage.setItem("theme", t); } catch {}
  }, theme);
  const page = await ctx.newPage();
  await page.goto(BASES[site] + route, { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y <= total; y += 7) {
    await page.evaluate((v) => window.scrollTo(0, v), y);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(1200);
  const video = page.video();
  await ctx.close();
  if (video) fs.renameSync(await video.path(), file);
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await webkit.launch();
  const report = [];
  let failed = false;
  for (const [site, route] of CHECK) {
    const slug = `${site}${route.replace(/\//g, "_")}`;
    for (const theme of ["light", "dark"]) {
      for (const pass of PASSES) {
        for (const flip of pass.h === 720 ? [false, true] : [false]) {
          const { frames, problems } = await stepPage(browser, site, route, theme, pass, { step: STEP, check: true, flip });
          const tag = `${pass.name}${flip ? "-flip" : ""}`;
          await sheet(browser, frames, `${site}${route} · ${theme} · ${tag}`, path.join(OUT, `${slug}-${theme}-${tag}.jpg`));
          report.push(...problems);
          if (problems.length) failed = true;
        }
      }
    }
    for (const theme of ["dark", "light"]) await film(browser, site, route, theme, path.join(OUT, `${slug}-${theme}.webm`));
  }
  for (const [site, route] of COMPARE) {
    const slug = `${site}${route.replace(/\//g, "_")}`;
    const { frames } = await stepPage(browser, site, route, "dark", PASSES[0], { step: 360, check: false });
    await sheet(browser, frames, `${site}${route} · dark · for comparison`, path.join(OUT, `compare-${slug}-dark.jpg`));
    await film(browser, site, route, "dark", path.join(OUT, `compare-${slug}-dark.webm`));
  }
  await browser.close();
  const text = report.length ? report.join("\n") : "No clipped text, empty cards, stray lines or sideways scroll in any frame.";
  fs.writeFileSync(path.join(OUT, "report.txt"), text + "\n");
  console.log(text);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
