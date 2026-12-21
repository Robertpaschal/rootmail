import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { env } from "./env";
import { openTryDailyCap, openTryEnabled } from "./open-try";

const saved = { OPEN_TRY: env.OPEN_TRY, MAIL_PROVIDER: env.MAIL_PROVIDER, SES_SANDBOX_MODE: env.SES_SANDBOX_MODE, CAP: env.OPEN_TRY_DAILY_SEND_CAP };
afterEach(() => {
  env.OPEN_TRY = saved.OPEN_TRY;
  env.MAIL_PROVIDER = saved.MAIL_PROVIDER;
  env.SES_SANDBOX_MODE = saved.SES_SANDBOX_MODE;
  env.OPEN_TRY_DAILY_SEND_CAP = saved.CAP;
});

function sandboxed(open: string | undefined) {
  env.OPEN_TRY = open;
  env.MAIL_PROVIDER = "ses";
  env.SES_SANDBOX_MODE = undefined;
  env.OPEN_TRY_DAILY_SEND_CAP = 3;
}

describe("open try-out", () => {
  it("is off unless switched on", () => {
    env.OPEN_TRY = undefined;
    assert.equal(openTryEnabled(), false);
    env.OPEN_TRY = "TRUE";
    assert.equal(openTryEnabled(), true);
  });

  it("caps a codeless account on our sandboxed route", () => {
    sandboxed("true");
    assert.equal(openTryDailyCap({ isBeta: false, isInternal: false }), 3);
  });

  it("never touches a tester, our own account, or an org on its own provider", () => {
    sandboxed("true");
    assert.equal(openTryDailyCap({ isBeta: true }), null);
    assert.equal(openTryDailyCap({ isInternal: true }), null);
    assert.equal(openTryDailyCap({ isBeta: false, byoActive: true }), null);
  });

  it("changes nothing while the switch is off", () => {
    sandboxed(undefined);
    assert.equal(openTryDailyCap({ isBeta: false }), null);
  });

  it("lifts once production access lands", () => {
    sandboxed("true");
    env.SES_SANDBOX_MODE = "false";
    assert.equal(openTryDailyCap({ isBeta: false }), null);
    env.SES_SANDBOX_MODE = undefined;
    env.MAIL_PROVIDER = "mock";
    assert.equal(openTryDailyCap({ isBeta: false }), null);
  });
});
