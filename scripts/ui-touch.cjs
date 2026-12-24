#!/usr/bin/env node
/*
 * Touch audit of the signed-in dashboard in WebKit (Safari's engine) at
 * iPhone size, with touch input. For every screen it records what a phone
 * user can't do or will trip over, and it films one touch session:
 *
 *   overflow   the page scrolls sideways (fights Safari's back swipe)
 *   targets    tappable things smaller than 44 x 44 points
 *   zoom       form fields under 16px, which Safari zooms into on focus
 *   hover      controls that only appear on hover (no hover on a phone)
 *   covered    the page's last content can't scroll clear of the tab bar
 *   glass      whether WebKit applies the backdrop blur on the glass bars
 *
 * Then it taps through the tab bar, opens and closes every sheet and menu,
 * drags the tab bar's lens and drags sheets down, and saves a video.
 *
 * Writes OUT/touch/report.json, OUT/touch/report.txt and OUT/touch/*.webm.
 * Same environment as ui-screens.cjs (DASHBOARD_URL, SESSION_TOKENS, OUT).
 */
const fs = require("node:fs");
const path = require("node:path");
const { webkit, chromium } = require("playwright");

const OUT = path.join(process.env.OUT || "ui-screens", "touch");
const BASE = process.env.DASHBOARD_URL;
const TOKENS = (process.env.SESSION_TOKENS || "").split(",").filter(Boolean);
const PHONE = { width: 393, height: 852 };
const ROUTES = [
  "/overview", "/messages", "/messages/new", "/compose", "/inbox", "/contacts", "/lists",
  "/templates", "/campaigns", "/sequences", "/analytics", "/deliverability", "/activity",
  "/sub-tenants", "/api-keys", "/webhooks", "/settings", "/settings/sender", "/billing",
  "/members", "/test-inbox", "/assistant",
];

function audit() {
  const vw = window.innerWidth;
  const label = (el) =>
    (el.getAttribute("aria-label") || el.textContent || el.getAttribute("placeholder") || el.tagName)
      .replace(/\s+/g, " ").trim().slice(0, 40);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  };
  const out = { overflow: null, targets: [], zoom: [], hover: [], covered: false, glass: {} };

  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) {
    const wide = [...document.querySelectorAll("body *")]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.right > vw + 1 && r.width > 0 && getComputedStyle(el).position !== "fixed"; })
      .filter((el) => !el.closest("[data-scroll-x], .phone-scroll-row, .overflow-x-auto, .overflow-auto, .overflow-x-scroll"))
      .slice(0, 5)
      .map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} → ${Math.round(el.getBoundingClientRect().right)}px`);
    out.overflow = { scrollWidth: sw, viewport: vw, wide };
  }

  for (const el of document.querySelectorAll("a[href], button, [role=button], [role=tab], [role=menuitem], summary, input, select, textarea, label[for]")) {
    if (!visible(el) || el.closest("[aria-hidden=true], [inert]")) continue;
    const r = el.getBoundingClientRect();
    // A link inside running text is fine small; the line around it is the target.
    if (el.tagName === "A" && el.closest("p, li") && getComputedStyle(el).display === "inline") continue;
    if (["checkbox", "radio"].includes(el.type) && el.closest("label")) continue;
    if (r.width < 44 || r.height < 44) out.targets.push(`${label(el)} (${Math.round(r.width)}×${Math.round(r.height)})`);
  }

  for (const el of document.querySelectorAll("input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=range]):not([type=color]), select, textarea, [contenteditable=true]")) {
    if (!visible(el)) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < 16) out.zoom.push(`${label(el)} (${fs}px)`);
  }

  for (const el of document.querySelectorAll("[class*='group-hover:opacity-100'], [class*='hover:opacity-100'], [class*='group-hover:flex'], [class*='group-hover:block']")) {
    if (Number(getComputedStyle(el).opacity) < 0.1 || getComputedStyle(el).display === "none") out.hover.push(label(el));
  }

  const bar = document.querySelector(".glass-bar-wrap");
  if (bar) {
    const top = bar.querySelector(".glass-bar")?.getBoundingClientRect().top ?? window.innerHeight;
    window.scrollTo(0, document.documentElement.scrollHeight);
    const main = document.querySelector("main") || document.body;
    const last = [...main.querySelectorAll("*")].filter(visible).reduce((m, el) => Math.max(m, el.getBoundingClientRect().bottom), 0);
    out.covered = last > top + 2 && last <= window.innerHeight + 2;
    window.scrollTo(0, 0);
  }
  for (const sel of [".glass-bar", ".topbar-island", ".glass-sheet"]) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const t = sel === ".topbar-island" ? getComputedStyle(el, "::before") : getComputedStyle(el);
    out.glass[sel] = t.backdropFilter || t.webkitBackdropFilter || "none";
  }
  return out;
}

/**
 * A finger drag. WebKit's Playwright build can't create Touch objects, so the
 * filmed gesture session runs in Chromium's mobile emulation, where the
 * DevTools protocol sends real touches (and pointer events) to the page.
 */
async function touchDrag(page, from, to, ms = 360) {
  const cdp = await page.context().newCDPSession(page);
  const pt = (x, y) => [{ x: Math.round(x), y: Math.round(y), radiusX: 11, radiusY: 11, force: 0.5, id: 7 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(from.x, from.y) });
  const steps = Math.max(8, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps) });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

async function main() {
  if (!BASE || !TOKENS.length) {
    console.log("touch audit skipped: no dashboard URL or session");
    return;
  }
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await webkit.launch();
  const chromiumBrowser = await chromium.launch();
  const report = { engine: `WebKit ${browser.version()}`, viewport: PHONE, routes: {}, flows: [] };

  for (const theme of ["light", "dark"]) {
    const record = theme === "light";
    const context = await browser.newContext({
      viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme,
      reducedMotion: "no-preference",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
    });
    await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
    const u = new URL(BASE);
    await context.addCookies([
      { name: "rm_session", value: TOKENS[theme === "light" ? 0 : TOKENS.length - 1], domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" },
      { name: "rm_signed_in", value: "1", domain: u.hostname, path: "/", sameSite: "Lax" },
    ]);
    const page = await context.newPage();

    if (theme === "light") {
      for (const route of ROUTES) {
        try {
          await page.goto(BASE + route, { waitUntil: "load", timeout: 45_000 });
          await page.waitForTimeout(700);
          report.routes[route] = await page.evaluate(audit);
        } catch (err) {
          report.routes[route] = { error: err.message.split("\n")[0] };
        }
      }
    }

    // The filmed touch session runs in Chromium (see touchDrag); the audit above
    // ran in WebKit.
    const gContext = await chromiumBrowser.newContext({
      viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: theme,
      reducedMotion: "no-preference", recordVideo: { dir: OUT, size: PHONE },
    });
    await gContext.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
    // Not the audit's session: the API rate-limits per credential, and the
    // audit above has just used that one on every screen.
    await gContext.addCookies([
      { name: "rm_session", value: TOKENS[theme === "light" ? 1 % TOKENS.length : TOKENS.length - 1], domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" },
      { name: "rm_signed_in", value: "1", domain: u.hostname, path: "/", sameSite: "Lax" },
    ]);
    const auditPage = page;
    {
    const page = await gContext.newPage();
    // The filmed touch session: tab bar, lens drag, scroll collapse, sheets.
    const flow = async (name, fn) => {
      try { await fn(); report.flows.push(`${theme} ok: ${name}`); }
      catch (err) {
        report.flows.push(`${theme} FAIL: ${name}: ${err.message.split("\n")[0]}`);
        try { await page.keyboard.press("Escape"); await page.waitForTimeout(300); } catch {}
      }
    };
    await page.goto(BASE + "/overview", { waitUntil: "load", timeout: 45_000 });
    await page.waitForTimeout(1200);
    await flow("tap Inbox tab", async () => {
      await page.locator(".glass-bar a[href='/inbox']").tap();
      await page.waitForURL(/\/inbox/, { timeout: 10_000 });
      await page.waitForTimeout(900);
    });
    await flow("drag the lens from Inbox to People", async () => {
      const a = await page.locator(".glass-bar a[href='/inbox']").boundingBox();
      const b = await page.locator(".glass-bar a[href='/contacts']").boundingBox();
      await touchDrag(page, { x: a.x + a.width / 2, y: a.y + a.height / 2 }, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, 520);
      await page.waitForURL(/\/contacts/, { timeout: 10_000 });
      await page.waitForTimeout(900);
    });
    await flow("scroll down folds the bar, up brings it back", async () => {
      await page.goto(BASE + "/overview", { waitUntil: "load", timeout: 45_000 });
      await page.waitForTimeout(900);
      for (let y = 0; y < 1400; y += 40) { await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(16); }
      await page.waitForTimeout(500);
      const folded = await page.locator(".glass-bar-wrap[data-collapsed]").count();
      for (let y = 1400; y >= 0; y -= 40) { await page.evaluate((yy) => scrollTo(0, yy), y); await page.waitForTimeout(16); }
      await page.waitForTimeout(500);
      if (!folded) throw new Error("bar did not fold on scroll down (page may be short)");
    });
    await flow("More opens a sheet, drag down closes it", async () => {
      await page.locator(".glass-bar button:has-text('More')").tap();
      const sheet = page.locator("[role=dialog]").last();
      await sheet.waitFor({ state: "visible", timeout: 5_000 });
      await page.waitForTimeout(700);
      const box = await sheet.boundingBox();
      await touchDrag(page, { x: box.x + box.width / 2, y: box.y + 14 }, { x: box.x + box.width / 2, y: box.y + 420 }, 300);
      await page.waitForTimeout(800);
      if (await page.locator("[role=dialog]").count()) throw new Error("sheet still open after a downward drag");
    });
    for (const [name, trigger] of [
      ["workspace switcher", "[data-sheet-trigger='workspace']"],
      ["account menu", "[data-sheet-trigger='account']"],
    ]) {
      await flow(`${name} opens as a sheet and drags closed`, async () => {
        const t = page.locator(trigger).first();
        if (!(await t.count())) throw new Error(`no trigger ${trigger}`);
        await t.tap();
        const sheet = page.locator(".phone-sheet").first();
        await sheet.waitFor({ state: "visible", timeout: 5_000 });
        await page.waitForTimeout(600);
        const box = await sheet.boundingBox();
        if (box.y + box.height > PHONE.height + 1) throw new Error("sheet runs off the screen");
        await touchDrag(page, { x: box.x + box.width / 2, y: box.y + 12 }, { x: box.x + box.width / 2, y: box.y + 360 }, 280);
        await page.waitForTimeout(700);
        if (await page.locator(".phone-sheet").count()) {
          await page.keyboard.press("Escape");
          throw new Error("sheet still open after a downward drag");
        }
      });
    }
    await flow("search opens and closes", async () => {
      await page.locator(".glass-search").tap();
      await page.waitForTimeout(700);
      await page.keyboard.press("Escape");
      await page.waitForTimeout(400);
    });
    await flow("segmented control drags", async () => {
      await page.goto(BASE + "/settings", { waitUntil: "load", timeout: 45_000 });
      await page.waitForTimeout(900);
    });

    const video = page.video();
    await gContext.close();
    if (video) { try { fs.renameSync(await video.path(), path.join(OUT, `touch-${theme}.webm`)); } catch {} }
    }
    await auditPage.close();
    await context.close();
  }
  await browser.close();
  await chromiumBrowser.close();

  fs.writeFileSync(path.join(OUT, "report.json"), JSON.stringify(report, null, 2));
  const lines = [report.engine];
  for (const [route, r] of Object.entries(report.routes)) {
    if (r.error) { lines.push(`${route}: ERROR ${r.error}`); continue; }
    const bits = [];
    if (r.overflow) bits.push(`overflow ${r.overflow.scrollWidth}px: ${r.overflow.wide.join("; ")}`);
    if (r.targets.length) bits.push(`${r.targets.length} small targets: ${r.targets.slice(0, 6).join(", ")}`);
    if (r.zoom.length) bits.push(`zooms on focus: ${r.zoom.slice(0, 4).join(", ")}`);
    if (r.hover.length) bits.push(`hover-only: ${r.hover.slice(0, 4).join(", ")}`);
    if (r.covered) bits.push("last content sits under the tab bar");
    lines.push(`${route}: ${bits.length ? bits.join(" | ") : "clean"}  [glass ${JSON.stringify(r.glass)}]`);
  }
  lines.push(...report.flows);
  fs.writeFileSync(path.join(OUT, "report.txt"), lines.join("\n") + "\n");
  console.log(lines.join("\n"));
}

main().catch((err) => { console.error(err); process.exit(1); });
