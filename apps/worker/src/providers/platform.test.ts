import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { env } from "@rootmail/core";
import { getPlatformProvider } from "./index";

const saved = { MAIL_PROVIDER: env.MAIL_PROVIDER, PLATFORM_MAIL_PROVIDER: env.PLATFORM_MAIL_PROVIDER };

// getProvider() caches its first answer, so these only check the cases that do
// not depend on that cache: the platform provider is built from its own setting.
describe("getPlatformProvider", () => {
  afterEach(() => Object.assign(env, saved));

  it("sends our own mail through Mailgun when PLATFORM_MAIL_PROVIDER is mailgun", () => {
    env.MAIL_PROVIDER = "ses";
    env.PLATFORM_MAIL_PROVIDER = "mailgun";
    assert.equal(getPlatformProvider("someone@example.com").name, "mailgun");
  });

  it("keeps Amazon's simulator and our test recipients on the customer route", () => {
    env.MAIL_PROVIDER = "ses";
    env.PLATFORM_MAIL_PROVIDER = "mailgun";
    assert.equal(getPlatformProvider("success+signup-probe-1@simulator.amazonses.com").name, "ses");
  });
});
