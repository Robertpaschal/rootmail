import { NextResponse, type NextRequest } from "next/server";
import { SIGNED_IN_HOME } from "@/lib/home";
import { INVITE_COOKIE, SESSION_COOKIE, SIGNED_IN_HINT } from "@/lib/session";

const PUBLIC_PATHS = ["/login", "/signup"];

/**
 * Pages a link in an email opens, with or without a session in this browser:
 * people click it in another browser, on their phone, or in a mail app's
 * built-in browser, where our cookie does not exist. Sending them to /login
 * dropped the token on the floor. Unlike PUBLIC_PATHS, a signed-in visitor is
 * NOT bounced home either. Each page authenticates by its own single-use token,
 * spent only on a button press.
 */
const EMAIL_LINK_PATHS = ["/verify-email", "/forgot-password", "/reset-password", "/accept-invite"];
const THIRTY_DAYS = 60 * 60 * 24 * 30;

/**
 * The parent domain the cross-subdomain "signed-in" hint is scoped to (e.g.
 * ".rootmail.io"), so the marketing + developer sites can read it. Prefer the
 * explicit COOKIE_DOMAIN, but fall back to deriving the registrable parent from
 * the request host: edge middleware can't reliably read runtime-only env (it's
 * inlined at build, where COOKIE_DOMAIN isn't set), and the host is an
 * unambiguous source of truth. Returns undefined for localhost / bare IPs so the
 * cookie is host-only in dev (on localhost it's shared across ports anyway).
 */
function hintDomain(req: NextRequest): string | undefined {
  const env = process.env.COOKIE_DOMAIN;
  if (env && env.length > 0) return env;
  const host = req.nextUrl.hostname;
  if (!host || host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return undefined;
  const labels = host.split(".");
  if (labels.length < 2) return undefined;
  return "." + labels.slice(-2).join("."); // app.rootmail.io -> .rootmail.io
}

/**
 * Keep the non-secret rm_signed_in hint in lockstep with the real session on
 * EVERY request — not just at login — so a user who was already signed in when
 * the hint shipped still gets it on their next page load, and it's cleared once
 * the session is gone. The hint carries no token; rm_session stays httpOnly +
 * host-only. Only writes when the state actually changed, to avoid a redundant
 * Set-Cookie on every request.
 */
function syncHint(req: NextRequest, hasSession: boolean, res: NextResponse): NextResponse {
  const hasHint = req.cookies.get(SIGNED_IN_HINT)?.value === "1";
  if (hasSession && !hasHint) {
    res.cookies.set(SIGNED_IN_HINT, "1", {
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: THIRTY_DAYS,
      domain: hintDomain(req),
    });
  } else if (!hasSession && hasHint) {
    res.cookies.set(SIGNED_IN_HINT, "", { path: "/", maxAge: 0, domain: hintDomain(req) });
  }
  return res;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasSession = req.cookies.has(SESSION_COOKIE);

  // The OAuth start + callback routes must be reachable WITHOUT a session (the
  // session is minted by the callback) — and a signed-in user must not be
  // bounced mid-flow either. They validate provider + CSRF state themselves and
  // redirect appropriately, so let them through untouched.
  if (pathname.startsWith("/oauth/")) {
    return NextResponse.next();
  }

  // The SSO flow (email prompt → IdP redirect → ACS) is the same shape: the ACS
  // mints the session, so it must run without one, and a signed-in user shouldn't
  // be bounced mid-flow. Let the whole /sso subtree through.
  if (pathname === "/sso" || pathname.startsWith("/sso/")) {
    return NextResponse.next();
  }

  // Hosted audience signup pages are for the CUSTOMER'S subscribers — fully
  // public, branded per audience, session or not.
  if (pathname.startsWith("/subscribe/")) {
    return NextResponse.next();
  }

  if (EMAIL_LINK_PATHS.includes(pathname)) {
    return syncHint(req, hasSession, NextResponse.next());
  }

  // Someone who left an invitation to sign in or sign up comes back to it, by
  // whichever door they came in: password, code, Google, GitHub or SSO all land
  // on one of these. Once only, so nobody is held on an invitation.
  const invite = req.cookies.get(INVITE_COOKIE)?.value;
  if (hasSession && invite && ["/", SIGNED_IN_HOME, "/onboarding"].includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/accept-invite";
    url.search = `?token=${encodeURIComponent(invite)}`;
    const res = NextResponse.redirect(url);
    res.cookies.set(INVITE_COOKIE, "", { path: "/", maxAge: 0 });
    return syncHint(req, hasSession, res);
  }

  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Not signed in → send to login.
  if (!hasSession && !isPublic) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return syncHint(req, hasSession, NextResponse.redirect(url));
  }

  // Already signed in → skip the auth screens. The one exception is the
  // multi-account door: `?add=1` means the user asked, from inside the app, to
  // sign into a SECOND identity, so bouncing them home because they already
  // have a session is precisely the behaviour we're removing. The flag only
  // reaches the auth pages; it grants nothing on its own, and creating a new
  // account through this door still needs an invite code while the beta is on
  // (the API enforces that, on both the password and the social path).
  // `reset=1` is the other: a reset signs every device out, this one included,
  // so the cookie here is dead and the sign-in form is where they need to be.
  const addingAccount = req.nextUrl.searchParams.get("add") === "1" || req.nextUrl.searchParams.get("reset") === "1";
  if (hasSession && isPublic && !addingAccount) {
    const url = req.nextUrl.clone();
    url.pathname = SIGNED_IN_HOME;
    return syncHint(req, hasSession, NextResponse.redirect(url));
  }

  if (hasSession && pathname === "/") {
    const url = req.nextUrl.clone();
    url.pathname = SIGNED_IN_HOME;
    return syncHint(req, hasSession, NextResponse.redirect(url));
  }

  return syncHint(req, hasSession, NextResponse.next());
}

export const config = {
  matcher: [
    // `api` is excluded so route handlers answer for themselves. Redirecting a
    // fetch() to /login is worse than useless: fetch follows the redirect, gets
    // 200 with the sign-in PAGE, and the caller parses HTML as if it were the
    // response it asked for. The stream reader would find no SSE frames in it
    // and report "the assistant stopped unexpectedly" — when the real answer is
    // "your session expired". Handlers return a real 401 instead.
    //
    // THE ICON ROUTES MUST ALL BE LISTED, and `apple-icon.png` was not.
    // `favicon.ico` and `icon.svg` were excluded here from the start; the
    // apple touch icon arrived later and inherited the auth wall, so
    // /apple-icon.png answered 307 → /login. A browser asking for a home-screen
    // icon and being handed a sign-in page just shows no icon, which is a
    // failure with no error anywhere. Any new file in `app/` that a browser
    // fetches WITHOUT a session belongs in this list, the web app manifest
    // included (a phone reads it when adding the dashboard to the home screen).
    "/((?!api|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|manifest.webmanifest|pwa-icon|robots.txt|sitemap.xml|impersonate).*)",
  ],
};
