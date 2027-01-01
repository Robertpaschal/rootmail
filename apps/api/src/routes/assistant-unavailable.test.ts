import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { closeQueues, closeRedis, env } from "@rootmail/core";
import { closeDb } from "@rootmail/db";
import { TOOLS } from "../lib/assistant";
import { createSession, provisionAccount } from "../lib/auth";
import { buildServer } from "../server";

// With no model to ask, the answer is "not available", never something that could be sent to a customer.
let app: Awaited<ReturnType<typeof buildServer>>;
let auth: { authorization: string };
let org: string;
const key = env.ANTHROPIC_API_KEY;
before(async () => {
  env.ANTHROPIC_API_KEY = undefined;
  const a = await provisionAccount({ email: `noai-${Date.now()}@example.test`, passwordHash: null, name: "No AI" });
  org = a.organizationId;
  auth = { authorization: `Bearer ${(await createSession(a.user.id, a.production.id)).token}` };
  app = await buildServer();
  await app.ready();
});
after(async () => {
  env.ANTHROPIC_API_KEY = key;
  await app.close();
  const { db, organizations } = await import("@rootmail/db");
  const { eq } = await import("drizzle-orm");
  await db.delete(organizations).where(eq(organizations.id, org));
  await closeQueues();
  await closeRedis();
  await closeDb();
});
const call = (method: "GET" | "POST", url: string, payload?: object) => app.inject({ method, url, headers: auth, payload });

it("every way of asking says so, counts nothing and makes nothing", async () => {
  const chat = (await call("POST", "/v1/assistant/chats")).json().id;
  for (const url of ["/v1/templates/ai-draft", "/v1/assistant", `/v1/assistant/chats/${chat}/messages`, `/v1/assistant/chats/${chat}/messages/stream`]) {
    const res = await call("POST", url, { prompt: "set up a welcome sequence for new people" });
    assert.equal(res.statusCode, 503, `${url}: ${res.body}`);
    assert.equal(res.json().error.type, "assistant_unavailable");
    assert.doesNotMatch(res.body, /ANTHROPIC|API_KEY/);
  }
  assert.deepEqual((await call("GET", "/v1/sequences")).json().data, []);
  const meter = (await call("GET", "/v1/assistant/credits")).json();
  assert.deepEqual([meter.used, meter.available], [0, false]);
});

it("a sequence the assistant makes waits for a person to start it", () => {
  const { body } = TOOLS.find((t) => t.name === "create_sequence")!;
  assert.equal(body!({ name: "Welcome", steps: [] }).status, "paused");
  assert.equal(body!({ name: "Welcome", steps: [], status: "active" }).status, "active");
});

it("someone in the dashboard isn't held to the number for an API key", async () => {
  const limit = async (authorization: string) => Number((await app.inject({ method: "GET", url: "/v1/templates", headers: { authorization } })).headers["x-ratelimit-limit"]);
  assert.equal(await limit(auth.authorization), 3_000);
  const key = (await call("POST", "/v1/api-keys", { name: "k" })).json().key;
  assert.equal(await limit(`Bearer ${key}`), 300);
});
