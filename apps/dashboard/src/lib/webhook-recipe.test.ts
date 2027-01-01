import assert from "node:assert/strict";
import { describe, it } from "node:test";
import ts from "typescript";
import { webhookSignature } from "@rootmail/core";
import { ALL_PAGES } from "@rootmail/docs";

// The check we print in the docs, run exactly as printed against a signature
// made the way deliveries are signed. It once compared hex with base64url, so
// every developer who copied it refused every webhook.
type Verify = (raw: string, header: string, secret: string) => boolean;

async function printed(): Promise<Verify> {
  const block = ALL_PAGES.flatMap((p) => p.blocks).find((b) => b.kind === "code" && b.label === "verify-webhook.ts");
  assert.ok(block && block.kind === "code", "the docs print verify-webhook.ts");
  const { outputText } = ts.transpileModule(block.code, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  const mod = (await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`)) as { verify: Verify };
  return mod.verify;
}

describe("the webhook check in the docs", () => {
  const body = JSON.stringify({ event: "message.delivered", data: { id: "msg_1" } });
  const now = () => Math.floor(Date.now() / 1000);

  it("accepts a real delivery", async () => {
    const verify = await printed();
    assert.equal(verify(body, webhookSignature(body, "whsec_right", now()), "whsec_right"), true);
  });

  it("refuses a wrong secret, a changed body, an old delivery and a broken header without throwing", async () => {
    const verify = await printed();
    const header = webhookSignature(body, "whsec_right", now());
    assert.equal(verify(body, header, "whsec_wrong"), false);
    assert.equal(verify(body + " ", header, "whsec_right"), false);
    assert.equal(verify(body, webhookSignature(body, "whsec_right", now() - 3600), "whsec_right"), false);
    assert.equal(verify(body, `t=${now()},v1=short`, "whsec_right"), false);
    assert.equal(verify(body, `t=${now()}`, "whsec_right"), false);
  });
});
