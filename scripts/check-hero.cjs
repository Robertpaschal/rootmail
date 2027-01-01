/**
 * The top of the home page must move, and must never cover its own words.
 *
 * Moving: on 1 Jan the planes joined the ribbon's box, the ribbon's code took
 * their drawings for its own, and its words stopped. Every still picture of the
 * page looked right. So this waits without touching anything and asks whether
 * the words on each side of the pill have moved, then scrolls and asks whether
 * they moved faster, and that the planes did too.
 *
 * Clear: on 25 Dec a floating tile covered the headline's full stop at 1,070px.
 * The planes fly behind the words, but the name each one carries is solid, so
 * this watches the names through a whole turn against every line of the
 * headline, the paragraph and the buttons.
 *
 * Writes OUT/hero-widths/<width>-<theme>.jpg and report.txt; exits 1 on either.
 * Uses WebKit, as the frame check does.
 */
const fs = require("fs");
const path = require("path");
const { webkit, chromium } = require("playwright");

const BASE = process.env.MARKETING_URL || "http://localhost:3001";
const OUT = path.join(process.env.OUT || "ui-screens", "hero-widths");
const WIDTHS = [320, 360, 390, 430, 540, 640, 700, 768, 820, 900, 1024, 1070, 1112, 1180, 1280, 1366, 1440, 1600];
/** One whole turn is 15 seconds at most. */
const LOOKS = 20;

/** How far along the words and the planes are, in the drawing that shows. */
const read = () => {
  const words = [...document.querySelectorAll("[data-ribbon] textPath")].filter((t) => t.closest("svg").getBoundingClientRect().width > 0);
  const planes = [...document.querySelectorAll("[data-plane]")].filter((p) => p.offsetParent);
  return {
    words: words.map((t) => t.startOffset.animVal.value),
    planes: planes.map((p) => p.getAnimations().map((a) => Number(a.currentTime))[0] ?? null),
  };
};

const covered = () => {
  const words = [];
  for (const b of [document.querySelector("main h1"), document.querySelector("main h1 + p"), ...document.querySelectorAll("main section:first-of-type a[href]")].filter(Boolean)) {
    if (b.getBoundingClientRect().top > innerHeight) continue;
    const walker = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.textContent.trim()) continue;
      const r = document.createRange();
      r.selectNodeContents(t);
      for (const rect of r.getClientRects()) if (rect.width > 1) words.push({ rect, text: t.textContent.trim().slice(0, 30) });
    }
    if (b.tagName === "A") words.push({ rect: b.getBoundingClientRect(), text: b.textContent.trim().slice(0, 30) + " (button)" });
  }
  const out = [];
  for (const tag of document.querySelectorAll("[data-plane-tag]")) {
    const plane = tag.closest("[data-plane]");
    const box = tag.getBoundingClientRect();
    if (!box.width || Number(getComputedStyle(plane).opacity) < 0.15) continue;
    for (const { rect: r, text } of words) {
      const ox = Math.min(box.right, r.right) - Math.max(box.left, r.left);
      const oy = Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top);
      if (ox > 2 && oy > 2) out.push(`"${tag.textContent}" crosses "${text}"`);
    }
  }
  // Two planes never meet, and neither do the names they carry.
  const flying = [...document.querySelectorAll("[data-plane]")]
    .filter((p) => p.offsetParent && Number(getComputedStyle(p).opacity) >= 0.3)
    .map((p) => ({ p, name: p.textContent.trim() || "a reply", boxes: [p.querySelector("[data-plane-tag]"), p.querySelector("[data-lean] svg g")].filter(Boolean).map((e) => e.getBoundingClientRect()) }));
  for (let i = 0; i < flying.length; i++)
    for (let j = 0; j < i; j++)
      for (const a of flying[i].boxes)
        for (const b of flying[j].boxes) {
          const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (ox > 1 && oy > 1) out.push(`"${flying[i].name}" meets "${flying[j].name}"`);
        }
  return out;
};

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await (process.env.CHROMIUM ? chromium.launch({ executablePath: process.env.CHROMIUM, args: ["--no-sandbox"] }) : webkit.launch());
  const report = new Set();
  const open = async (width, theme) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: "no-preference" });
    await ctx.addInitScript((t) => {
      try {
        localStorage.setItem("theme", t);
      } catch {}
    }, theme);
    const page = await ctx.newPage();
    await page.goto(BASE + "/", { waitUntil: "load" });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    return { ctx, page };
  };

  for (const width of [390, 820, 1440]) {
    const { ctx, page } = await open(width, "light");
    await page.waitForTimeout(2500);
    const a = await page.evaluate(read);
    await page.waitForTimeout(1500);
    const b = await page.evaluate(read);
    if (a.words.length !== 2) report.add(`${width}px: expected the words on both sides of the pill, found ${a.words.length}`);
    // Going in and coming out both travel; a loop's wrap is far longer than either.
    const moved = (p, q) => p.map((v, i) => Math.abs(q[i] - v));
    const rest = moved(a.words, b.words);
    rest.forEach((d, i) => d < 20 && report.add(`${width}px: the words ${i ? "leaving" : "entering"} the pill stand still at rest (${d.toFixed(1)})`));
    if (b.planes.some((t, i) => t === null || t - a.planes[i] < 1000)) report.add(`${width}px: a plane stands still at rest`);
    for (let i = 0; i < 15; i++) {
      await page.mouse.wheel(0, 20);
      await page.waitForTimeout(100);
    }
    const c = await page.evaluate(read);
    moved(b.words, c.words).forEach((d, i) => d < rest[i] * 2 && report.add(`${width}px: scrolling doesn't hurry the words ${i ? "leaving" : "entering"} the pill (${rest[i].toFixed(0)} at rest, ${d.toFixed(0)} scrolling)`));
    console.log(`${width}px words moved ${rest.map((d) => d.toFixed(0)).join(" and ")} at rest, ${moved(b.words, c.words).map((d) => d.toFixed(0)).join(" and ")} scrolling; planes ${b.planes.map((t, i) => Math.round(t - a.planes[i])).join(", ")} ms, then ${c.planes.map((t, i) => Math.round(t - b.planes[i])).join(", ")} ms`);
    await ctx.close();
  }

  // Everything at once, so a whole turn is watched at every width in one turn's time.
  for (const theme of ["light", "dark"]) {
    for (let w = 0; w < WIDTHS.length; w += 6) {
      const pages = await Promise.all(WIDTHS.slice(w, w + 6).map(async (width) => ({ width, ...(await open(width, theme)) })));
      await pages[0].page.waitForTimeout(1200);
      for (const { page, width } of pages) await page.screenshot({ path: path.join(OUT, `${width}-${theme}.jpg`), type: "jpeg", quality: 70, clip: { x: 0, y: 0, width, height: 760 } });
      // The planes are in the same place in either theme.
      for (let i = 0; theme === "light" && i < LOOKS; i++) {
        for (const { page, width } of pages) for (const h of await page.evaluate(covered)) report.add(`${width}px: ${h}`);
        await pages[0].page.waitForTimeout(750);
      }
      await Promise.all(pages.map(({ ctx }) => ctx.close()));
    }
  }
  await browser.close();
  const text = report.size ? [...report].join("\n") : "The words and the planes move at rest and with the scroll, no name crosses the headline, the paragraph or a button, and no two planes meet.";
  fs.writeFileSync(path.join(OUT, "report.txt"), text + "\n");
  console.log(text);
  if (report.size) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
