#!/usr/bin/env node
/*
 * Screenshots of every public page and the main signed-in screens, at phone,
 * tablet and desktop widths, in light and dark. Run by
 * .github/workflows/ui-screens.yml against a real local stack (mock mail), so
 * a design change can be seen on every screen size before it is released.
 *
 * Environment:
 *   MARKETING_URL, DASHBOARD_URL, DEVELOPERS_URL  base URLs (no trailing /)
 *   SESSION_TOKENS  comma-separated signed-in dashboard sessions (rm_session);
 *                   one per theme/size pass, because the API rate-limits per
 *                   credential
 *   OUT             output directory (default ./ui-screens)
 *   FRESH_TOKEN     a session for an account that has not finished onboarding
 *   ADMIN_URL, STAFF_TOKEN  the staff console and a staff session (rm_staff_session)
 *   ONLY            optional comma list of groups: marketing,auth,app,onboarding,developers
 *   EMAIL_DIR       optional folder of rendered system mail (.html), pictured
 *                   at phone and desktop width under OUT/emails/
 *
 * CommonJS on purpose: the workflow installs Playwright outside the
 * workspace and resolves it through NODE_PATH, which `require` honours.
 */
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");
const { cardEdges } = require("./lib/card-edges.cjs");

const OUT = process.env.OUT || "ui-screens";
const SIZES = [
  { name: "phone", width: 390, height: 844, mobile: true },
  { name: "tablet", width: 820, height: 1180, mobile: true },
  { name: "desktop", width: 1440, height: 900, mobile: false },
];
// The signed-in dashboard is also shot at the narrowest and widest common
// phones, where cramped rows and wrapped labels show first.
const NARROW = [
  { name: "phone-320", width: 320, height: 640, mobile: true },
  { name: "phone-430", width: 430, height: 932, mobile: true },
];
const THEMES = ["light", "dark"];

const groups = {
  marketing: {
    base: process.env.MARKETING_URL,
    routes: ["/", "/pricing", "/beta", "/about", "/blog", "/docs", "/changelog", "/contact", "/check", "/careers", "/legal/privacy", "/no-such-page", "/screens-error"],
  },
  auth: {
    base: process.env.DASHBOARD_URL,
    routes: ["/login", "/signup", "/forgot-password", "/subscribe/none"],
  },
  app: {
    base: process.env.DASHBOARD_URL,
    signedIn: true,
    routes: [
      "/overview", "/messages", "/messages/new", "/compose", "/inbox", "/contacts",
      "/lists", "/templates", "/campaigns", "/sequences", "/analytics", "/deliverability",
      "/activity", "/sub-tenants", "/api-keys", "/webhooks", "/settings", "/settings/sender",
      "/billing", "/members", "/test-inbox", "/assistant", "/no-such-page", "/screens-error",
    ],
  },
  onboarding: {
    base: process.env.DASHBOARD_URL,
    signedIn: true,
    fresh: true,
    routes: ["/onboarding"],
  },
  developers: {
    base: process.env.DEVELOPERS_URL,
    routes: ["/", "/docs", "/docs/quickstart", "/docs/messages", "/no-such-page", "/screens-error"],
  },
  admin: {
    base: process.env.ADMIN_URL,
    staff: true,
    routes: ["/", "/orgs", "/leads", "/support", "/analytics", "/staff", "/pricing", "/content"],
  },
};

// Routes that are meant to fail: the 404 page, and a probe that throws (only
// when the stack runs with RM_SCREENS=1) so the error page can be photographed.
const MEANT_TO_FAIL = new Set(["/no-such-page", "/screens-error"]);

const only = (process.env.ONLY || "").split(",").map((s) => s.trim()).filter(Boolean);
const slug = (r) => (r === "/" ? "home" : r.replace(/^\//, "").replace(/[\/\[\]]+/g, "_"));

async function shoot() {
  const browser = await chromium.launch();
  const failures = [];
  let count = 0;
  for (const [group, cfg] of Object.entries(groups)) {
    if (only.length && !only.includes(group)) continue;
    if (!cfg.base) {
      console.log(`skip ${group}: no base URL`);
      continue;
    }
    await Promise.all(THEMES.map(async (theme) => {
      for (const size of cfg.signedIn ? [...SIZES, ...NARROW] : SIZES) {
        const context = await browser.newContext({
          viewport: { width: size.width, height: size.height },
          deviceScaleFactor: 1,
          isMobile: size.mobile,
          hasTouch: size.mobile,
          colorScheme: theme,
          reducedMotion: "reduce",
        });
        // Every app reads localStorage 'theme' before paint; set it so the
        // theme is deterministic whatever the app's default is.
        await context.addInitScript((t) => {
          try { localStorage.setItem("theme", t); } catch {}
        }, theme);
        const tokens = (process.env.SESSION_TOKENS || "").split(",").filter(Boolean);
        if (cfg.signedIn && tokens.length) {
          const u = new URL(cfg.base);
          const token = cfg.fresh && process.env.FRESH_TOKEN ? process.env.FRESH_TOKEN : tokens[Math.max(0, THEMES.indexOf(theme) * SIZES.length + SIZES.indexOf(size)) % tokens.length];
          await context.addCookies([
            { name: "rm_session", value: token, domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" },
            { name: "rm_signed_in", value: "1", domain: u.hostname, path: "/", sameSite: "Lax" },
          ]);
        }
        if (cfg.staff && process.env.STAFF_TOKEN) {
          const u = new URL(cfg.base);
          await context.addCookies([{ name: "rm_staff_session", value: process.env.STAFF_TOKEN, domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
        }
        const page = await context.newPage();
        // Uncaught errors in the page are recorded against the route that
        // raised them, so a crash shows up as a line, not just a blank shot.
        let pageErrors = [];
        page.on("pageerror", (e) => pageErrors.push(String(e.message || e).split("\n")[0].slice(0, 200)));
        for (const route of cfg.routes) {
          pageErrors = [];
          const dir = path.join(OUT, group, slug(route));
          fs.mkdirSync(dir, { recursive: true });
          const file = path.join(dir, `${size.name}-${theme}.jpg`);
          try {
            // "load" plus fonts, not "networkidle": signed-in pages poll, so
            // networkidle waits out its full timeout on every one of them.
            const res = await page.goto(cfg.base + route, { waitUntil: "load", timeout: 45_000 });
            await page.evaluate(() => document.fonts && document.fonts.ready);
            await page.waitForTimeout(600);
            // Six shots per page share a few sessions, so the API's rate limit
            // can answer instead of the page. Wait it out and load again, so
            // the shot shows the screen and not "This didn't load".
            for (let tries = 0; tries < 4; tries++) {
              const wait = await page.evaluate(() => {
                const m = document.body.innerText.match(/Rate limit exceeded[^\d]*(\d+)?/i);
                return m ? Number(m[1] || 10) : 0;
              });
              if (!wait) break;
              await page.waitForTimeout(Math.min(65, wait + 2) * 1000);
              await page.goto(cfg.base + route, { waitUntil: "load", timeout: 45_000 });
              await page.evaluate(() => document.fonts && document.fonts.ready);
              await page.waitForTimeout(600);
            }
            const h = await page.evaluate(() => document.documentElement.scrollHeight);
            await page.screenshot({
              path: file,
              type: "jpeg",
              quality: 62,
              fullPage: h <= 9000,
            });
            // A page too tall for one capture is also shot in screen-high
            // segments (at most sixteen), so every section can be reviewed.
            if (h > 9000) {
              const vh = size.height;
              const n = Math.min(16, Math.ceil(h / vh));
              // Pinned bars (nav, beta strip, help button) would repeat in
              // every segment; hide them so the segments stitch into one page.
              await page.evaluate(() => {
                for (const el of document.querySelectorAll("body *")) {
                  const cs = getComputedStyle(el);
                  const pos = cs.position;
                  // Only bars that float over content (they carry a z-index);
                  // a sticky heading beside its section stays in the picture.
                  const z = Number.parseInt(cs.zIndex, 10);
                  if ((pos === "fixed" || pos === "sticky") && z >= 10) el.setAttribute("data-screens-hidden", el.style.visibility || "-");
                }
                for (const el of document.querySelectorAll("[data-screens-hidden]")) el.style.visibility = "hidden";
              });
              for (let i = 1; i < n; i++) {
                await page.evaluate((y) => window.scrollTo(0, y), i * vh);
                await page.waitForTimeout(250);
                await page.screenshot({ path: file.replace(/\.jpg$/, `-${String(i).padStart(2, "0")}.jpg`), type: "jpeg", quality: 62 });
              }
              await page.evaluate(() => {
                for (const el of document.querySelectorAll("[data-screens-hidden]")) {
                  const v = el.getAttribute("data-screens-hidden");
                  el.style.visibility = v === "-" ? "" : v;
                  el.removeAttribute("data-screens-hidden");
                }
                window.scrollTo(0, 0);
              });
            }
            // Horizontal overflow is the most common responsive bug and is
            // invisible in a cropped screenshot, so record it.
            const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
            if (overflow > 1) failures.push(`${group}${route} ${size.name}/${theme}: page is ${overflow}px wider than the screen`);
            if (res && res.status() >= 400 && !MEANT_TO_FAIL.has(route)) failures.push(`${group}${route} ${size.name}/${theme}: HTTP ${res.status()}`);
            if (theme === "light" && size.name === "desktop") {
              // Content past its card's edge or clipped by a scrolling box, at
            // every size (light only: the geometry is the same in dark).
            if (theme === "light") {
              for (const p of await page.evaluate(cardEdges, false)) failures.push(`${group}${route} ${size.name}: ${p}`);
            }
            if (!MEANT_TO_FAIL.has(route)) for (const e of [...new Set(pageErrors)]) failures.push(`${group}${route}: page error: ${e}`);
            }
            count++;
          } catch (err) {
            failures.push(`${group}${route} ${size.name}/${theme}: ${err.message.split("\n")[0]}`);
          }
        }
        await context.close();
      }
    }));
  }
  // The phone tab bar adapts to scrolling, which a still of the page can't
  // show: picture it open, collapsed while scrolling down, and open again on
  // the way up, and record the same moves as a short video (motion allowed).
  const tokensForBar = (process.env.SESSION_TOKENS || "").split(",").filter(Boolean);
  if (groups.app.base && tokensForBar.length && (!only.length || only.includes("app"))) {
    const dir = path.join(OUT, "app", "phone-tab-bar");
    fs.mkdirSync(dir, { recursive: true });
    // The page passes above used every session; let the API's per-minute
    // limit reset so the header loads its workspace and account.
    await new Promise((r) => setTimeout(r, 61_000));
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
        colorScheme: theme, reducedMotion: "no-preference",
        recordVideo: theme === "light" ? { dir, size: { width: 390, height: 844 } } : undefined,
      });
      await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
      const u = new URL(groups.app.base);
      await context.addCookies([
        { name: "rm_session", value: tokensForBar[tokensForBar.length - 1], domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" },
        { name: "rm_signed_in", value: "1", domain: u.hostname, path: "/", sameSite: "Lax" },
      ]);
      const page = await context.newPage();
      try {
        await page.goto(groups.app.base + "/overview", { waitUntil: "load", timeout: 45_000 });
        await page.evaluate(() => document.fonts && document.fonts.ready);
        await page.waitForTimeout(900);
        await page.screenshot({ path: path.join(dir, `1-open-${theme}.jpg`), type: "jpeg", quality: 80 });
        for (let i = 0; i < 14; i++) { await page.evaluate(() => window.scrollBy(0, 60)); await page.waitForTimeout(40); }
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(dir, `2-collapsed-${theme}.jpg`), type: "jpeg", quality: 80 });
        for (let i = 0; i < 5; i++) { await page.evaluate(() => window.scrollBy(0, -50)); await page.waitForTimeout(40); }
        await page.waitForTimeout(700);
        await page.screenshot({ path: path.join(dir, `3-reopened-${theme}.jpg`), type: "jpeg", quality: 80 });
        // The sheets that replace dropdowns on a phone: the full menu, and the
        // workspace switcher rising from the bottom.
        try {
          await page.locator(".glass-bar button", { hasText: "More" }).first().click({ timeout: 5000 });
          await page.waitForTimeout(700);
          await page.screenshot({ path: path.join(dir, `4-more-sheet-${theme}.jpg`), type: "jpeg", quality: 80 });
          await page.keyboard.press("Escape");
          await page.waitForTimeout(400);
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.waitForTimeout(500);
          await page.locator(".topbar-workspace").first().click({ timeout: 5000 });
          await page.waitForTimeout(700);
          await page.screenshot({ path: path.join(dir, `5-workspace-sheet-${theme}.jpg`), type: "jpeg", quality: 80 });
          await page.keyboard.press("Escape");
          await page.waitForTimeout(400);
        } catch (err) {
          failures.push(`app/phone-tab-bar sheets ${theme}: ${err.message.split("\n")[0]}`);
        }
        if (theme === "light") {
          // One more cycle for the video, then a tap on the small pill.
          for (let i = 0; i < 8; i++) { await page.evaluate(() => window.scrollBy(0, 70)); await page.waitForTimeout(40); }
          await page.waitForTimeout(900);
          await page.locator('.glass-bar [aria-current="page"]').first().click({ timeout: 5000 });
          await page.waitForTimeout(1200);
        }
        count += 3;
      } catch (err) {
        failures.push(`app/phone-tab-bar ${theme}: ${err.message.split("\n")[0]}`);
      }
      const video = page.video();
      await context.close();
      if (video) {
        try { fs.renameSync(await video.path(), path.join(dir, "tab-bar.webm")); } catch {}
      }
    }
  }

  // SCROLL RECORDINGS. Every pass above renders with reduced motion, so the
  // scroll scenes and the ambient light never show in a still. This pass
  // allows motion and records a slow scroll top to bottom of the marketing
  // and developer homepages, on a phone and on a desktop, plus stills at
  // fixed points so the scenes can be checked mid-travel. It also opens the
  // phone menu once.
  for (const [group, cfgRec] of [["marketing", groups.marketing], ["developers", groups.developers]]) {
    if (!cfgRec || !cfgRec.base || (only.length && !only.includes(group))) continue;
    const dir = path.join(OUT, group, "scroll");
    fs.mkdirSync(dir, { recursive: true });
    for (const v of [{ name: "phone", width: 390, height: 844, mobile: true }, { name: "desktop", width: 1440, height: 900, mobile: false }]) {
      for (const theme of THEMES) {
        const record = { dir, size: { width: v.width, height: v.height } };
        const context = await browser.newContext({
          viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1, isMobile: v.mobile, hasTouch: v.mobile,
          colorScheme: theme, reducedMotion: "no-preference", recordVideo: record,
        });
        await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
        const page = await context.newPage();
        try {
          await page.goto(cfgRec.base + "/", { waitUntil: "load", timeout: 45_000 });
          await page.evaluate(() => document.fonts && document.fonts.ready);
          await page.waitForTimeout(1500);
          await page.screenshot({ path: path.join(dir, `${v.name}-${theme}-00.jpg`), type: "jpeg", quality: 78 });
          // CLIPPED CONTENT. A section clips its own overflow, so a card that
          // runs past the screen never widens the page and the overflow check
          // above can't see it. List anything visible that pokes past either
          // edge, outside the places built to scroll or slide sideways.
          if (v.mobile && theme === "light") {
            const poking = await page.evaluate(() => {
              const out = [];
              const W = window.innerWidth;
              for (const el of document.querySelectorAll("main *, footer *")) {
                if (el.closest('[aria-hidden="true"], [data-who], .aurora, svg, [class*="overflow-x-auto"], [class*="snap-x"]')) continue;
                const r = el.getBoundingClientRect();
                if (r.width < 8 || r.height < 8) continue;
                if (r.right > W + 2 || r.left < -2) {
                  const cs = getComputedStyle(el);
                  if (cs.visibility === "hidden" || cs.display === "none" || cs.position === "fixed") continue;
                  out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(" ").slice(0, 3).join(".")} ${Math.round(r.left)}..${Math.round(r.right)}`);
                  if (out.length >= 8) break;
                }
              }
              return out;
            });
            for (const p of poking) failures.push(`${group}/ phone: runs past the screen: ${p}`);
          }

          const total = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
          const step = v.mobile ? 22 : 34;
          let y = 0, shot = 1, nextShot = v.height * 0.9;
          while (y < total) {
            y += step;
            // "instant": the site sets smooth scrolling on <html>, and a smooth
            // scrollTo restarted every frame never catches up with the script.
            await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: "instant" }), y);
            await page.waitForTimeout(24);
            if (y >= nextShot && theme === "light") {
              await page.waitForTimeout(250);
              await page.screenshot({ path: path.join(dir, `${v.name}-${theme}-${String(shot).padStart(2, "0")}.jpg`), type: "jpeg", quality: 72 });
              shot++;
              nextShot += v.height * 0.9;
            }
          }
          await page.waitForTimeout(2500);
          await page.screenshot({ path: path.join(dir, `${v.name}-${theme}-end.jpg`), type: "jpeg", quality: 78 });
          if (v.mobile && group === "marketing") {
            await page.evaluate(() => window.scrollTo(0, 0));
            await page.waitForTimeout(600);
            try {
              await page.locator('button[aria-controls="mobile-site-menu"]').click({ timeout: 4000 });
              await page.waitForTimeout(1000);
              await page.screenshot({ path: path.join(dir, `${v.name}-${theme}-menu.jpg`), type: "jpeg", quality: 78 });
              await page.locator('button[aria-controls="mobile-site-menu"]').click({ timeout: 4000 });
              await page.waitForTimeout(500);
            } catch (err) {
              failures.push(`${group}/scroll menu ${theme}: ${err.message.split("\n")[0]}`);
            }
          }
          count++;
        } catch (err) {
          failures.push(`${group}/scroll ${v.name} ${theme}: ${err.message.split("\n")[0]}`);
        }
        const video = page.video();
        await context.close();
        if (video) {
          try { fs.renameSync(await video.path(), path.join(dir, `${v.name}-${theme}.webm`)); } catch {}
        }
      }
    }
  }

  // DASHBOARD TOUR. A signed-in walk through the product with motion on, on a
  // phone (light) and a desktop (dark): Home scrolled top to bottom, then
  // Messages, Audience, Analytics, Campaigns and Settings, a pause on each.
  // It is the recording the owner watches to judge the dashboard as a whole.
  if (groups.app.base && tokensForBar.length && (!only.length || only.includes("app"))) {
    const dir = path.join(OUT, "app", "tour");
    fs.mkdirSync(dir, { recursive: true });
    await new Promise((r) => setTimeout(r, 61_000));
    const stops = ["/messages", "/contacts", "/analytics", "/campaigns", "/settings"];
    for (const v of [
      { name: "phone", width: 390, height: 844, mobile: true, theme: "light" },
      { name: "desktop", width: 1440, height: 900, mobile: false, theme: "dark" },
    ]) {
      const context = await browser.newContext({
        viewport: { width: v.width, height: v.height }, deviceScaleFactor: 1, isMobile: v.mobile, hasTouch: v.mobile,
        colorScheme: v.theme, reducedMotion: "no-preference", recordVideo: { dir, size: { width: v.width, height: v.height } },
      });
      await context.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, v.theme);
      const u = new URL(groups.app.base);
      await context.addCookies([
        { name: "rm_session", value: tokensForBar[tokensForBar.length - 1], domain: u.hostname, path: "/", httpOnly: true, sameSite: "Lax" },
      ]);
      const page = await context.newPage();
      try {
        await page.goto(groups.app.base + "/overview", { waitUntil: "load", timeout: 45_000 });
        await page.waitForTimeout(2000);
        const total = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
        for (let y = 0; y < total; y += v.mobile ? 18 : 28) {
          await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: "instant" }), y);
          await page.waitForTimeout(24);
        }
        await page.waitForTimeout(800);
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        for (const stop of stops) {
          await page.goto(groups.app.base + stop, { waitUntil: "load", timeout: 45_000 });
          await page.waitForTimeout(1800);
          const h = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
          for (let y = 0; y < Math.min(h, v.height * 1.2); y += v.mobile ? 18 : 28) {
            await page.evaluate((yy) => window.scrollTo({ top: yy, behavior: "instant" }), y);
            await page.waitForTimeout(24);
          }
          await page.waitForTimeout(700);
        }
        count++;
      } catch (err) {
        failures.push(`app/tour ${v.name}: ${err.message.split("\n")[0]}`);
      }
      const video = page.video();
      await context.close();
      if (video) {
        try { fs.renameSync(await video.path(), path.join(dir, `${v.name}-${v.theme}.webm`)); } catch {}
      }
    }
  }

  // rootmail's own mail, rendered to files by apps/api/scripts/render-system-mail.ts.
  // Light only: mail clients choose their own dark treatment.
  if (process.env.EMAIL_DIR && fs.existsSync(process.env.EMAIL_DIR) && (!only.length || only.includes("emails"))) {
    for (const size of SIZES.filter((s) => s.name !== "tablet")) {
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1, isMobile: size.mobile });
      const page = await context.newPage();
      for (const f of fs.readdirSync(process.env.EMAIL_DIR).filter((n) => n.endsWith(".html")).sort()) {
        const dir = path.join(OUT, "emails", f.replace(/\.html$/, ""));
        fs.mkdirSync(dir, { recursive: true });
        try {
          await page.goto("file://" + path.resolve(process.env.EMAIL_DIR, f), { waitUntil: "load" });
          await page.screenshot({ path: path.join(dir, `${size.name}-light.jpg`), type: "jpeg", quality: 70, fullPage: true });
          count++;
        } catch (err) {
          failures.push(`emails/${f} ${size.name}: ${err.message.split("\n")[0]}`);
        }
      }
      await context.close();
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, "report.txt"), [`${count} screenshots`, ...failures].join("\n") + "\n");
  console.log(`${count} screenshots`);
  for (const f of failures) console.log("WARN", f);
}

shoot().catch((err) => {
  console.error(err);
  process.exit(1);
});
