#!/usr/bin/env node
/*
 * Fails when a site header doesn't fit a phone. For the marketing and
 * developer sites, in WebKit (Safari's engine) at 360, 375, 393 and 430 points,
 * at the top of the page and scrolled, in light and dark, it checks that:
 *   - the page doesn't scroll sideways;
 *   - every visible thing in the header sits inside the header's bar;
 *   - nothing from the header shows below the bar over the page.
 * Run by .github/workflows/ui-screens.yml against the local stack.
 */
const { webkit } = require("playwright");

const SITES = [
  ["marketing", process.env.MARKETING_URL, ["/", "/pricing", "/about"]],
  ["developers", process.env.DEVELOPERS_URL, ["/", "/docs", "/docs/quickstart"]],
];
const WIDTHS = [360, 375, 393, 430];

function measure() {
  const vw = document.documentElement.clientWidth;
  const header = document.querySelector("header");
  const problems = [];
  if (document.documentElement.scrollWidth > vw + 1) problems.push(`page scrolls sideways (${document.documentElement.scrollWidth}px)`);
  if (!header) return problems;
  const bar = header.querySelector(".nav-island") || header;
  const b = bar.getBoundingClientRect();
  if (b.right > vw + 0.5 || b.left < -0.5) problems.push(`bar runs off the screen (${Math.round(b.left)}–${Math.round(b.right)} of ${vw})`);
  for (const el of header.querySelectorAll("a, button, nav, span, svg")) {
    if (el.closest(".menu-sheet, [hidden]")) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    const name = (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30);
    if (r.right > b.right + 1 || r.left < b.left - 1) problems.push(`"${name}" sticks out of the bar sideways`);
    if (r.top > b.bottom - 1 || r.bottom > b.bottom + 1) problems.push(`"${name}" sits below the bar`);
  }
  return [...new Set(problems)];
}

(async () => {
  const browser = await webkit.launch();
  const failures = [];
  let checks = 0;
  for (const [site, base, routes] of SITES) {
    if (!base) continue;
    for (const theme of ["light", "dark"]) {
      for (const width of WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true, colorScheme: theme });
        await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
        const page = await context.newPage();
        for (const route of routes) {
          try {
            await page.goto(base + route, { waitUntil: "load", timeout: 45_000 });
            await page.waitForTimeout(500);
            for (const y of [0, 1600]) {
              await page.evaluate((yy) => scrollTo(0, yy), y);
              await page.waitForTimeout(250);
              checks++;
              for (const p of await page.evaluate(measure)) failures.push(`${site}${route} ${width}pt ${theme} ${y ? "scrolled" : "top"}: ${p}`);
            }
          } catch (err) {
            failures.push(`${site}${route} ${width}pt ${theme}: ${err.message.split("\n")[0]}`);
          }
        }
        await context.close();
      }
    }
  }
  await browser.close();
  console.log(`header fit: ${checks} checks, ${failures.length} problems`);
  for (const f of failures) console.log("FAIL", f);
  process.exit(failures.length ? 1 : 0);
})();
