#!/usr/bin/env node
/**
 * Is everything a visitor or customer touches up, seen from outside AWS?
 *
 * Run every ten minutes by .github/workflows/uptime.yml. Read-only. A check
 * must fail three times, twenty seconds apart, before it counts, so one slow
 * reply or a release swapping a container never raises an alarm.
 */
import { connect } from "node:tls";
import { appendFileSync } from "node:fs";

const CERT_DAYS = 14;
const pages = [
  { name: "rootmail.io", url: "https://rootmail.io/", has: "ootmail" },
  { name: "rootmail.io pricing", url: "https://rootmail.io/pricing", has: "ootmail" },
  { name: "Developer site", url: "https://developers.rootmail.io/", has: "ootmail" },
  { name: "Dashboard sign-in", url: "https://app.rootmail.io/login", has: "ootmail" },
  { name: "Dashboard sign-up", url: "https://app.rootmail.io/signup", has: "ootmail" },
  { name: "heypascal.me", url: "https://heypascal.me/", has: "Nnamani" },
];

async function page({ url, has }) {
  const started = Date.now();
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "rootmail-uptime" } });
  const body = await res.text();
  if (res.status !== 200) throw new Error(`answered ${res.status}`);
  if (!body.includes(has)) throw new Error("answered, but not with our page");
  return `${Date.now() - started} ms`;
}

async function api() {
  const res = await fetch("https://api.rootmail.io/health", { signal: AbortSignal.timeout(20_000) });
  const body = await res.json();
  if (body.status !== "ok") throw new Error(`status ${body.status}: ${JSON.stringify(body.checks)}`);
  // "unknown" means a worker from before it reported itself; only a silence is a fault.
  if (body.worker === "stale") throw new Error("the worker has gone quiet: mail is accepted but not being sent");
  if (body.faults === "high") throw new Error("many unexpected errors in the last twenty minutes: read the API and worker logs");
  return `ok, worker ${body.worker ?? "not reported"}`;
}

function certificate(host) {
  return new Promise((resolve, reject) => {
    const socket = connect({ host, port: 443, servername: host, timeout: 15_000 }, () => {
      const days = Math.floor((Date.parse(socket.getPeerCertificate().valid_to) - Date.now()) / 86_400_000);
      socket.end();
      if (days < CERT_DAYS) reject(new Error(`certificate runs out in ${days} days`));
      else resolve(`${days} days left`);
    });
    socket.on("timeout", () => socket.destroy(new Error("no answer")));
    socket.on("error", reject);
  });
}

async function threeTries(run) {
  let last;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try { return { ok: true, note: await run() }; } catch (e) { last = e; }
    if (attempt < 3) await new Promise((r) => setTimeout(r, 20_000));
  }
  return { ok: false, note: last?.cause?.code ?? last?.message ?? String(last) };
}

const hosts = ["rootmail.io", "developers.rootmail.io", "app.rootmail.io", "api.rootmail.io", "heypascal.me"];
const results = await Promise.all([
  ...pages.map(async (p) => ({ name: p.name, ...(await threeTries(() => page(p))) })),
  threeTries(api).then((r) => ({ name: "API and worker", ...r })),
  ...hosts.map(async (h) => ({ name: `Certificate for ${h}`, ...(await threeTries(() => certificate(h))) })),
]);

for (const r of results) console.log(`${r.ok ? "up  " : "DOWN"}  ${r.name}: ${r.note}`);
const down = results.filter((r) => !r.ok);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `down=${down.length > 0}\n`);
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, results.map((r) => `- ${r.ok ? "Up" : "**DOWN**"} ${r.name}: ${r.note}`).join("\n") + "\n");
}
for (const r of down) console.log(`::error title=${r.name} is down::${r.note}`);
