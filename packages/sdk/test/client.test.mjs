import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import * as esm from "../dist/index.js";

const cjs = createRequire(import.meta.url)("../dist/index.cjs");

/** A client whose requests are recorded and answered here. */
function client(mod, status, body) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, ...init });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, mail: new mod.RootMail({ apiKey: "rm_test_x", fetch }) };
}

for (const [kind, mod] of Object.entries({ import: esm, require: cjs })) {
  test(`${kind}: sends to the live API with the key, the client domain and the idempotency key`, async () => {
    const { calls, mail } = client(mod, 202, { id: "msg_1" });
    const sent = await mail
      .withSubTenant("tnt_1")
      .send({ to: "a@example.com", subject: "Hi", html: "<p>Hi</p>", idempotencyKey: "k1" });
    assert.equal(sent.id, "msg_1");
    assert.equal(calls[0].url, "https://api.rootmail.io/v1/messages");
    assert.equal(calls[0].method, "POST");
    assert.equal(calls[0].headers.Authorization, "Bearer rm_test_x");
    assert.equal(calls[0].headers["X-Rootmail-Subtenant"], "tnt_1");
    assert.equal(calls[0].headers["Idempotency-Key"], "k1");
  });

  test(`${kind}: a refused request throws what the API said`, async () => {
    const { mail } = client(mod, 422, { error: { type: "validation_error", message: "Nope", details: { a: 1 } } });
    await assert.rejects(mail.send({ to: "a@example.com" }), (e) => {
      assert.ok(e instanceof mod.RootMailError);
      assert.deepEqual([e.status, e.code, e.message, e.details], [422, "validation_error", "Nope", { a: 1 }]);
      return true;
    });
  });

  test(`${kind}: pages a list, and replays and tests a webhook`, async () => {
    const { calls, mail } = client(mod, 200, { object: "list", data: [], next_cursor: null, has_more: false });
    await mail.messages.list({ limit: 100, cursor: "abc", status: "bounced" });
    await mail.templates.list();
    await mail.webhooks.deliveries("whe_1", { cursor: "abc" });
    await mail.webhooks.replay("whe_1", "whd_1");
    await mail.webhooks.test("whe_1");
    await mail.campaigns.cancel("cmp_1");
    assert.deepEqual(calls.map((c) => [c.method, c.url.replace("https://api.rootmail.io", "")]), [
      ["GET", "/v1/messages?limit=100&cursor=abc&status=bounced"],
      ["GET", "/v1/templates"],
      ["GET", "/v1/webhook-endpoints/whe_1/deliveries?cursor=abc"],
      ["POST", "/v1/webhook-endpoints/whe_1/deliveries/whd_1/replay"],
      ["POST", "/v1/webhook-endpoints/whe_1/test"],
      ["POST", "/v1/campaigns/cmp_1/cancel"],
    ]);
  });

  test(`${kind}: a contact import carries the permission the API asks for`, async () => {
    const { calls, mail } = client(mod, 200, {});
    await mail.imports.contacts({ entries: [{ email: "a@example.com", metadata: { plan: "pro" } }], permissionConfirmed: true });
    assert.deepEqual(JSON.parse(calls[0].body), { entries: [{ email: "a@example.com", metadata: { plan: "pro" } }], permission_confirmed: true });
  });
}
