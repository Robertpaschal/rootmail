import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { env } from "./env";
import { ownRouteSandboxed, platformMailProvider, platformMailSandboxed } from "./open-try";

const saved = { MAIL_PROVIDER: env.MAIL_PROVIDER, PLATFORM_MAIL_PROVIDER: env.PLATFORM_MAIL_PROVIDER, SES_SANDBOX_MODE: env.SES_SANDBOX_MODE };
const set = (v: Partial<typeof saved>) => Object.assign(env as Record<string, unknown>, v);

describe("platform mail provider", () => {
  afterEach(() => set(saved));

  it("follows MAIL_PROVIDER when unset, so nothing changes by default", () => {
    set({ MAIL_PROVIDER: "ses", PLATFORM_MAIL_PROVIDER: undefined, SES_SANDBOX_MODE: undefined });
    assert.equal(platformMailProvider(), "ses");
    assert.equal(platformMailSandboxed(), true);
    assert.equal(ownRouteSandboxed(), true);
  });

  it("moves only our own mail off the sandbox when set to mailgun", () => {
    set({ MAIL_PROVIDER: "ses", PLATFORM_MAIL_PROVIDER: "mailgun", SES_SANDBOX_MODE: undefined });
    assert.equal(platformMailProvider(), "mailgun");
    assert.equal(platformMailSandboxed(), false);
    assert.equal(ownRouteSandboxed(), true);
  });

  it("is never sandboxed once SES production access is on", () => {
    set({ MAIL_PROVIDER: "ses", PLATFORM_MAIL_PROVIDER: undefined, SES_SANDBOX_MODE: "false" });
    assert.equal(platformMailSandboxed(), false);
  });
});
