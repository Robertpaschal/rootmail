import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";
import { SIGNED_IN_HOME } from "./home";
import { verifyOutcomeCopy } from "./verify-email-copy";

const visit = (path: string, cookie?: string) =>
  middleware(new NextRequest(new URL(`https://app.rootmail.io${path}`), { headers: cookie ? { cookie } : {} }));
const passes = (res: Response) => res.headers.get("x-middleware-next") === "1" && !res.headers.get("location");

describe("email links and the session", () => {
  it("opens the verify link without a session instead of bouncing to /login and losing the token", () => {
    assert.ok(passes(visit("/verify-email?token=abc")));
  });

  it("opens the verify link with a session, and never clears or rewrites the session cookie", () => {
    const res = visit("/verify-email?token=abc", "rm_session=tok; rm_signed_in=1");
    assert.ok(passes(res));
    const set = res.headers.get("set-cookie") ?? "";
    assert.doesNotMatch(set, /rm_session=/);
    assert.doesNotMatch(set, /rm_signed_in=;/);
  });

  it("opens password reset and team invitations the same way: signed out, and with a session", () => {
    for (const path of ["/forgot-password", "/reset-password?token=abc", "/accept-invite?token=abc"]) {
      assert.ok(passes(visit(path)), path);
      assert.ok(passes(visit(path, "rm_session=tok; rm_signed_in=1")), path);
    }
    assert.match(visit("/verify-email/extra").headers.get("location") ?? "", /\/login$/);
  });

  it("brings someone who left an invitation to sign in back to it, once", () => {
    for (const door of [SIGNED_IN_HOME, "/", "/onboarding"]) {
      const res = visit(door, "rm_session=tok; rm_signed_in=1; rm_invite=abc");
      assert.equal(res.headers.get("location"), "https://app.rootmail.io/accept-invite?token=abc", door);
      assert.match(res.headers.get("set-cookie") ?? "", /rm_invite=;/);
    }
    // Not while they are still signing in, and not from anywhere else in the app.
    assert.ok(passes(visit("/login", "rm_invite=abc")));
    assert.ok(passes(visit("/contacts", "rm_session=tok; rm_signed_in=1; rm_invite=abc")));
  });

  it("shows the sign-in form after a reset, which signed this browser out too", () => {
    assert.ok(passes(visit("/login?reset=1", "rm_session=dead; rm_signed_in=1")));
  });

  it("still guards the app", () => {
    const res = visit("/settings");
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), "https://app.rootmail.io/login");
  });

  it("still sends signed-in visitors of /login home", () => {
    assert.equal(visit("/login", "rm_session=tok").headers.get("location"), `https://app.rootmail.io${SIGNED_IN_HOME}`);
  });

  it("sends signed-out visitors to sign in after verifying; an email link is never a login", () => {
    assert.equal(verifyOutcomeCopy("verified", false).href, "/login");
    assert.equal(verifyOutcomeCopy("verified", true).href, "/");
    assert.equal(verifyOutcomeCopy("failed", false).href, "/login");
  });
});
