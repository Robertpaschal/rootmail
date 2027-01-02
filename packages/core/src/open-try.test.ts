import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { env } from "./env";
import { heldOnOurRoute, openTryEnabled } from "./open-try";

const saved = { OPEN_TRY: env.OPEN_TRY, MAIL_PROVIDER: env.MAIL_PROVIDER, SES_SANDBOX_MODE: env.SES_SANDBOX_MODE };
afterEach(() => {
  env.OPEN_TRY = saved.OPEN_TRY;
  env.MAIL_PROVIDER = saved.MAIL_PROVIDER;
  env.SES_SANDBOX_MODE = saved.SES_SANDBOX_MODE;
});

function sandboxed(open: string | undefined) {
  env.OPEN_TRY = open;
  env.MAIL_PROVIDER = "ses";
  env.SES_SANDBOX_MODE = undefined;
}

describe("open try-out", () => {
  it("is off unless switched on", () => {
    env.OPEN_TRY = undefined;
    assert.equal(openTryEnabled(), false);
    env.OPEN_TRY = "TRUE";
    assert.equal(openTryEnabled(), true);
  });

  it("holds a codeless account on our sandboxed route, and a tester anywhere", () => {
    sandboxed("true");
    assert.equal(heldOnOurRoute({ isBeta: false, isInternal: false }), "open_try");
    assert.equal(heldOnOurRoute({ isBeta: true }), "beta");
  });

  it("never holds our own account", () => {
    sandboxed("true");
    assert.equal(heldOnOurRoute({ isInternal: true, isBeta: true }), null);
  });

  it("changes nothing while the switch is off", () => {
    sandboxed(undefined);
    assert.equal(heldOnOurRoute({ isBeta: false }), null);
  });

  it("lifts once production access lands", () => {
    sandboxed("true");
    env.SES_SANDBOX_MODE = "false";
    assert.equal(heldOnOurRoute({ isBeta: false }), null);
    env.SES_SANDBOX_MODE = undefined;
    env.MAIL_PROVIDER = "mock";
    assert.equal(heldOnOurRoute({ isBeta: false }), null);
  });
});
