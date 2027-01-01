/**
 * The floating tiles around the home headline must never cover a word.
 *
 * On 25 Dec the white reply tile covered the full stop of "Send your
 * business's email." at 1,070px wide in dark mode: between tablet and desktop
 * the headline's first line runs nearly edge to edge, and the tiles are placed
 * by percentages of the screen. This loads rootmail.io's home page at every
 * width from a small phone to a wide desktop, light and dark, measures each
 * visible tile against every line of the headline, the paragraph under it and
 * the buttons, and photographs the top of the page at each width.
 *
 * Writes OUT/hero-widths/<width>-<theme>.jpg and report.txt; exits 1 on any
 * overlap. Uses WebKit, as the frame check does.
 */
const fs = require("fs");
const path = require("path");
const { webkit } = require("playwright");

const BASE = process.env.MARKETING_URL || "http://localhost:3001";
const OUT = path.join(process.env.OUT || "ui-screens", "hero-widths");
const WIDTHS = [320, 360, 375, 390, 414, 430, 460, 480, 500, 540, 600, 640, 700, 768, 820, 900, 960, 1024, 1070, 1112, 1180, 1280, 1366, 1400, 1440, 1600];

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await webkit.launch();
  const report = [];
  for (const theme of ["light", "dark"]) {
    for (const width of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: "no-preference" });
      await ctx.addInitScript((t) => {
        try {
          localStorage.setItem("theme", t);
        } catch {}
      }, theme);
      const page = await ctx.newPage();
      await page.goto(BASE + "/", { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts && document.fonts.ready);
      await page.waitForTimeout(900);
      const hits = await page.evaluate(() => {
        const out = [];
        const words = [];
        const blocks = [document.querySelector("main h1"), document.querySelector("main h1 + p"), ...document.querySelectorAll("main section a[href]")].filter(Boolean);
        for (const b of blocks) {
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
        for (const tile of document.querySelectorAll("[data-hero-tile]")) {
          if (getComputedStyle(tile).display === "none") continue;
          const box = (tile.querySelector("[class*=rounded]") || tile).getBoundingClientRect();
          if (!box.width) continue;
          for (const w of words) {
            const r = w.rect;
            const ox = Math.min(box.right, r.right) - Math.max(box.left, r.left);
            const oy = Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top);
            if (ox > 2 && oy > 2) {
              out.push(`a tile covers "${w.text}"`);
              break;
            }
          }
        }
        return [...new Set(out)];
      });
      for (const h of hits) report.push(`${width}px ${theme}: ${h}`);
      await page.screenshot({ path: path.join(OUT, `${width}-${theme}.jpg`), type: "jpeg", quality: 70, clip: { x: 0, y: 0, width, height: Math.min(900, 760) } });
      await ctx.close();
    }
  }
  await browser.close();
  const text = report.length ? report.join("\n") : "No tile covers the headline, the paragraph or a button at any width.";
  fs.writeFileSync(path.join(OUT, "report.txt"), text + "\n");
  console.log(text);
  if (report.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
