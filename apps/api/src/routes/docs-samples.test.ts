import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, it } from "node:test";
import ts from "typescript";
import {
  API_REQUESTS_PER_MINUTE,
  closeQueues,
  closeRedis,
  env,
  FREE_LIMITS,
  getCampaignQueue,
  getSendQueue,
  getWebhookQueue,
  ORG_SENDS_PER_MINUTE,
  SANDBOX_TEST_SENDS_PER_DAY,
  WEBHOOK_DISABLE_THRESHOLD,
  WEBHOOK_EVENTS,
  WEBHOOK_MAX_ATTEMPTS,
  WEBHOOK_REPLAY_DAYS,
  webhookSignature,
} from "@rootmail/core";
import { closeDb } from "@rootmail/db";
// By path: the docs are plain data, and the API has no other use for them.
import { ALL_PAGES, type DocBlock, type DocPage } from "../../../../packages/docs/src/index";
import { buildServer } from "../server";
import { testAccount } from "../test-support/account";

// Every request printed in the docs is run as it stands: a shell reads it, with
// a curl that writes down what it was given, and the API answers it.
let app: Awaited<ReturnType<typeof buildServer>>;
let receiver: Server;
let bin: string;
const allowed = env.WEBHOOK_ALLOW_LOCAL;
type Me = Awaited<ReturnType<typeof testAccount>>;
type Code = Extract<DocBlock, { kind: "code" }>;

before(async () => {
  env.WEBHOOK_ALLOW_LOCAL = true;
  receiver = createServer((_req, res) => res.end());
  await new Promise<void>((r) => receiver.listen(0, "127.0.0.1", r));
  bin = mkdtempSync(join(tmpdir(), "docs-samples-"));
  writeFileSync(join(bin, "curl"), `#!${process.execPath}\nrequire("fs").appendFileSync(process.env.CALLS, JSON.stringify(process.argv.slice(2)) + "\\n");\n`);
  chmodSync(join(bin, "curl"), 0o755);
  app = await buildServer();
  await app.ready();
});
after(async () => {
  env.WEBHOOK_ALLOW_LOCAL = allowed;
  for (const q of [getCampaignQueue(), getSendQueue(), getWebhookQueue()]) await q.obliterate({ force: true });
  await app.close();
  receiver.close();
  rmSync(bin, { recursive: true });
  await closeQueues();
  await closeRedis();
  await closeDb();
});

interface Call {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  headers: Record<string, string>;
  body?: string;
}

function callsIn(sample: string): Call[] {
  const log = join(bin, "calls");
  writeFileSync(log, "");
  execFileSync("bash", ["-euc", sample], {
    cwd: bin,
    env: { PATH: `${bin}:${process.env.PATH}`, CALLS: log, ROOTMAIL_API_KEY: "KEY", CUSTOMER_ID: "tnt_7q2ktd", NEXT_CURSOR: "CURSOR" },
  });
  return readFileSync(log, "utf8").trim().split("\n").map((line) => {
    const args = JSON.parse(line) as string[];
    const call: Call = { method: "GET", path: "", headers: {} };
    for (let i = 0; i < args.length; i++) {
      const arg = args[i]!;
      if (arg === "-X") call.method = args[++i] as Call["method"];
      else if (arg === "-H") {
        const [name, ...value] = args[++i]!.split(": ");
        call.headers[name!.toLowerCase()] = value.join(": ");
      } else if (arg === "-d") {
        call.body = args[++i]!;
        if (call.method === "GET") call.method = "POST";
      } else if (arg.startsWith("https://api.rootmail.io")) call.path = arg.slice("https://api.rootmail.io".length);
      else assert.fail(`Unexpected argument in a sample: ${arg}`);
    }
    return call;
  });
}

/** The account a reader would have by the time they reach this page, and what the ids printed on it stand for. */
async function reader(me: Me, slug: string): Promise<Record<string, string>> {
  const make = async (method: "POST" | "GET", path: string, body?: object) => {
    const res = await me.call(app, method, path, body);
    assert.ok(res.status < 300, `${path} ${JSON.stringify(res.body)}`);
    return res.body;
  };
  const template = (s: string, html: string, type = "transactional") => make("POST", "/v1/templates", { name: s, slug: s, type, subject: s, html });
  await template("welcome", "<p>Hi {{name}}, {{action_url}}</p>");
  await template("password-reset", "<p>{{reset_url}}</p>");
  await template("renewal", "<p>Hi {{first_name}}, your {{plan}} plan renews soon.</p>");
  if (slug === "sequences") await template("getting-started", "<p>Hi {{name}}</p>");
  const [news, vip] = [await template("news", "<p>News</p>", "marketing"), await template("vip", "<p>VIP</p>", "marketing")];
  const list = await make("POST", "/v1/lists", { name: "News" });
  await make("POST", "/v1/imports/contacts", { permission_confirmed: true, list_id: list.id, entries: [{ email: "ada@example.com", name: "Ada Lovelace", metadata: { plan: "Growth" } }] });
  const campaign = await make("POST", "/v1/campaigns", { name: "News", list_id: list.id, template_id: news.id });
  const message = await make("POST", "/v1/messages", { to: "ada@example.com", subject: "Hi", html: "<p>Hi</p>" });
  const page = await make("GET", "/v1/messages?limit=1");
  await make("POST", "/v1/messages", { to: "ada@example.com", subject: "Hi", html: "<p>Hi</p>" });
  const cursor = (await make("GET", "/v1/messages?limit=1")).next_cursor;
  assert.equal(page.has_more, false);
  const hook = await make("POST", "/v1/webhook-endpoints", { url: `http://127.0.0.1:${(receiver.address() as AddressInfo).port}/` });
  const delivery = await make("POST", `/v1/webhook-endpoints/${hook.id}/test`);
  const sender = await make("POST", "/v1/senders", { email: `hi@${me.ws.replace("_", "-")}.example` });
  const thread = (await make("GET", "/v1/threads")).data[0];
  return {
    KEY: me.key,
    CURSOR: cursor,
    cmp_3k9x2: campaign.id,
    lst_8f21c4: list.id,
    tpl_8f21c4: news.id,
    tpl_8f21c5: vip.id,
    msg_1a2b3c4d5e: message.id,
    thr_5m2q8: thread.id,
    whe_4k8n: hook.id,
    whd_9x1c: delivery.id,
    "senders/:id": `senders/${sender.id}`,
  };
}

const requests = (page: DocPage) => page.blocks.filter((b): b is Code => b.kind === "code" && b.lang === "bash" && /^(#.*\n)*curl /.test(b.code));

/** Needs something outside this machine, so here it can only be read, not answered. */
const ELSEWHERE: Record<string, string> = {
  "POST /v1/sending-provider": "a provider account",
  "POST /v1/testing/recipients": "Amazon's sandbox",
  "POST /v1/assistant": "the model",
  "POST /v1/assets": "a file",
};

for (const page of ALL_PAGES.filter((p) => requests(p).length > 0)) {
  it(`runs every request on "${page.title}"`, async () => {
    const me = await testAccount("test", { postalAddress: "1 High Street, London" });
    try {
      const ids = await reader(me, page.slug);
      for (const sample of requests(page)) {
        if (sample.code.includes("-F ")) continue; // an upload: covered by the asset tests
        let last = "";
        for (const call of callsIn(sample.code)) {
          const real = (s: string) => Object.entries(ids).reduce((out, [printed, id]) => out.replaceAll(printed, id), s);
          const path = real(call.path);
          const payload = call.body === "@proof.json" ? last : call.body && real(call.body);
          if (payload) JSON.parse(payload);
          const headers = Object.fromEntries(Object.entries(call.headers).map(([k, v]) => [k, real(v)]));
          if (ELSEWHERE[`${call.method} ${call.path}`]) continue;
          const res = await app.inject({ method: call.method, url: path, headers, ...(payload ? { payload } : {}) });
          assert.ok(res.statusCode < 300, `${sample.label}: ${call.method} ${call.path} answered ${res.statusCode} ${res.body.slice(0, 400)}`);
          last = res.body;
          // "Request and response bodies are snake_case."
          const answer = res.json();
          for (const o of [answer, ...(Array.isArray(answer.data) ? answer.data : [])]) {
            assert.deepEqual(Object.keys(o).filter((k) => /[a-z][A-Z]/.test(k)), [], `${call.method} ${call.path}`);
          }
          if (call.path === "/v1/proof/verify") assert.equal(res.json().valid, true);
          if (call.method === "POST" && call.path === "/v1/sub-tenants") {
            const client = res.json().id as string;
            ids.tnt_7q2ktd = client;
            assert.equal((await me.call(app, "POST", `/v1/sub-tenants/${client}/verify`)).status, 200);
          }
        }
      }
    } finally {
      await me.remove();
    }
  });
}

it("names only endpoints that exist", () => {
  const served = new Set<string>();
  for (const page of ALL_PAGES) {
    for (const b of page.blocks) {
      if (b.kind !== "endpoint") continue;
      const path = b.path.split("?")[0]!;
      assert.ok(app.hasRoute({ method: b.method, url: path }), `${page.slug}: ${b.method} ${path} isn't a route`);
      served.add(`${b.method} ${path}`);
    }
  }
  assert.ok(served.size > 90);
});

const sampleNamed = (label: string) => {
  const found = ALL_PAGES.flatMap((p) => p.blocks).find((b): b is Code => b.kind === "code" && b.label === label);
  assert.ok(found, `No sample called ${label}`);
  return found.code;
};
const js = (source: string) => ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;

it("has no TypeScript or JSON sample that doesn't parse", () => {
  for (const page of ALL_PAGES) {
    for (const b of page.blocks) {
      if (b.kind !== "code") continue;
      if (b.lang === "json") JSON.parse(b.code);
      if (b.lang === "ts") {
        const { diagnostics } = ts.transpileModule(b.code, { reportDiagnostics: true });
        assert.deepEqual(diagnostics?.map((d) => ts.flattenDiagnosticMessageText(d.messageText, " ")), [], `${page.slug}: ${b.label}`);
      }
      if (b.lang === "json" && /^(message|tenant)\./.test(b.label ?? "")) {
        const event = JSON.parse(b.code);
        assert.ok((WEBHOOK_EVENTS as readonly string[]).includes(event.event) && event.event === b.label);
        assert.deepEqual(Object.keys(event), ["id", "event", "occurred_at", "data"]);
      }
    }
  }
});

it("prints a signature check that accepts our webhooks and nothing else", () => {
  const box = { exports: {} as { verify: (raw: string, header: string, secret: string) => boolean } };
  new Function("exports", "require", "Buffer", js(sampleNamed("verify-webhook.ts")))(box.exports, () => ({ default: crypto, __esModule: true }), Buffer);
  const now = Math.floor(Date.now() / 1000);
  const header = webhookSignature('{"a":1}', "whsec_x", now);
  assert.equal(box.exports.verify('{"a":1}', header, "whsec_x"), true);
  assert.equal(box.exports.verify('{"a":2}', header, "whsec_x"), false);
  assert.equal(box.exports.verify('{"a":1}', webhookSignature('{"a":1}', "whsec_x", now - 3600), "whsec_x"), false);
});

it("prints a retry that waits as long as it was told", async () => {
  const waits: number[] = [];
  const answers = [new Response("", { status: 429, headers: { "retry-after": "7" } }), new Response("", { status: 202 })];
  const request = new Function("fetch", "setTimeout", `${js(sampleNamed("retry.ts"))}; return request;`)(
    async () => answers.shift(),
    (done: () => void, ms: number) => (waits.push(ms), done()),
  ) as (url: string, init: object) => Promise<Response>;
  assert.equal((await request("https://api.rootmail.io/v1/messages", {})).status, 202);
  assert.deepEqual(waits, [7000]);
});

it("prints a loop that reads every message", async () => {
  const me = await testAccount();
  try {
    for (let i = 0; i < 3; i++) await me.call(app, "POST", "/v1/messages", { to: `p${i}@example.com`, subject: "s", html: "<p>h</p>" });
    const seen: string[] = [];
    const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor;
    await new AsyncFunction("fetch", "console", "process", js(sampleNamed("every-message.ts").replace("limit=100", "limit=2")))(
      async (url: URL, init: { headers: Record<string, string> }) => {
        const res = await app.inject({ method: "GET", url: url.pathname + url.search, headers: init.headers });
        return { json: async () => res.json() };
      },
      { log: (id: string) => seen.push(id) },
      { env: { ROOTMAIL_API_KEY: me.key } },
    );
    assert.equal(new Set(seen).size, 3);
  } finally {
    await me.remove();
  }
});

it("quotes the numbers we enforce", () => {
  const words = (slug: string) => JSON.stringify(ALL_PAGES.find((p) => p.slug === slug)!.blocks);
  const has = (slug: string, text: string) => assert.ok(words(slug).includes(text), `"${slug}" should say "${text}"`);
  has("rate-limits", `${API_REQUESTS_PER_MINUTE} requests a minute`);
  has("rate-limits", `${ORG_SENDS_PER_MINUTE} single emails a minute`);
  has("sandbox", `up to ${SANDBOX_TEST_SENDS_PER_DAY} a day`);
  has("errors", `${FREE_LIMITS.emails.toLocaleString("en-US")} free emails`);
  has("webhooks", `up to ${WEBHOOK_MAX_ATTEMPTS} times`);
  has("webhooks", `${WEBHOOK_DISABLE_THRESHOLD} events in a row`);
  has("webhooks", `for ${WEBHOOK_REPLAY_DAYS} days`);
});
