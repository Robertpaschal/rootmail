// Run after the Next builds. No network, credentials or real email required.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const dev = "apps/developers/.next";
const manifest = JSON.parse(await read(`${dev}/prerender-manifest.json`));
// Share-card image routes are prerendered too; they are images, not pages.
const docs = Object.keys(manifest.routes).filter((path) => path.startsWith("/docs/") && !path.endsWith("/opengraph-image"));
assert.ok(docs.length > 0, "Public docs must be prerendered, not personalized on the server");
assert.ok(manifest.routes["/"], "Developer homepage must remain prerendered");
const homepage = await read(`${dev}/server/app/index.html`);
assert.match(homepage, /rel="canonical" href="https:\/\/developers\.rootmail\.io\/?"/, "Developer homepage canonical URL");
assert.match(homepage, /property="og:url" content="https:\/\/developers\.rootmail\.io\/?"/, "Developer homepage Open Graph URL");
const sitemap = await read(`${dev}/server/app/sitemap.xml.body`);
for (const path of docs) {
  assert.ok(sitemap.includes(`<loc>https://developers.rootmail.io${path}</loc>`), `Missing sitemap entry: ${path}`);
  const html = await read(`${dev}/server/app${path}.html`);
  assert.ok(html.includes(`rel="canonical" href="https://developers.rootmail.io${path}"`), `Wrong canonical: ${path}`);
  assert.ok(html.includes(`property="og:url" content="https://developers.rootmail.io${path}"`), `Wrong Open Graph URL: ${path}`);
}
assert.ok(!sitemap.includes("<lastmod>"), "Do not invent documentation modification dates");
const llms = await read(`${dev}/server/app/llms.txt.body`);
for (const path of docs) assert.ok(llms.includes(`https://developers.rootmail.io${path}.md`), `Missing from llms.txt: ${path}`);
const robots = await read(`${dev}/server/app/robots.txt.body`);
assert.ok(robots.includes("Sitemap: https://developers.rootmail.io/sitemap.xml"));
assert.ok(robots.includes("Disallow: /api/"));

const marketing = await read("apps/marketing/.next/server/app/sitemap.xml.body");
assert.ok(marketing.includes("<loc>https://rootmail.io/check</loc>"));
assert.ok(marketing.includes("<loc>https://rootmail.io/beta</loc>"));
assert.ok(!marketing.includes("<loc>https://rootmail.io/docs</loc>"), "Do not submit redirect URLs");
for (const entry of marketing.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  if (!entry[1].includes("/blog/")) assert.ok(!entry[1].includes("<lastmod>"), "Static routes have no observed modification date");
}
// Every page on the marketing site says what it is, once, in valid JSON.
for (const [page, type] of [["index", "SoftwareApplication"], ["pricing", "BreadcrumbList"], ["check", "WebApplication"], ["blog/why-we-built-rootmail", "BlogPosting"]]) {
  const html = await read(`apps/marketing/.next/server/app/${page}.html`);
  const data = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]));
  assert.equal(data.length, 1, `One JSON-LD block on ${page}`);
  assert.ok(data[0]["@graph"].some((node) => node["@type"] === type), `${page} needs a ${type}`);
}
// The ownership and IndexNow keys must keep being served from both sites.
for (const app of ["marketing", "developers"]) {
  const key = (await read("scripts/indexnow.mjs")).match(/KEY = "([0-9a-f]{32})"/)[1];
  assert.equal(await read(`apps/${app}/public/${key}.txt`), key, `${app} serves the IndexNow key`);
  assert.match(await read(`apps/${app}/public/google165d9ffb4d201365.html`), /^google-site-verification: /);
}
console.log(`Public SEO checks passed: ${docs.length} prerendered docs, canonical URLs, robots and sitemaps.`);
