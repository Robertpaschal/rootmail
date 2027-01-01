import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/app/auth-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OAuthButtons } from "../oauth-buttons";
import { signupGate } from "@/lib/signup-gate";
import { pendingInvite } from "@/lib/pending-invite";
import { SignupForm } from "./signup-form";

// Render per-request so OAuth provider buttons reflect runtime env (the OAuth
// creds are injected at runtime, not baked at build) — otherwise they'd be
// statically empty.
export const metadata: Metadata = {
  title: "Create your account",
  description: "Start sending from your own address with rootmail. 3,000 sends a month free.",
  alternates: { canonical: "/signup" },
  robots: { index: true, follow: true },
  openGraph: { title: "Create your account · rootmail", description: "Start sending from your own address with rootmail. 3,000 sends a month free.", url: "/signup" },
};

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  // The invite email links here with the code already attached, so a tester
  // never has to copy it by hand — and "Continue with Google" can carry it too.
  // `add=1` arrives from "Add another account" — a second identity for a browser
  // that already has one. The beta gate is untouched: the API still demands an
  // invite code to CREATE an account, through this door like any other.
  searchParams: Promise<{ invite_code?: string; error?: string; add?: string }>;
}) {
  const { invite_code: inviteCode, error, add } = await searchParams;
  const adding = add === "1";
  const { inviteRequired, amazonEmail } = await signupGate();
  const invite = await pendingInvite();
  return (
    <AuthShell>
        <Card>
          <CardHeader>
            <CardTitle className="text-[1.75rem] leading-tight tracking-[-0.03em]">
              {adding ? "Create another account" : "Create your account"}
            </CardTitle>
            <CardDescription>
              {invite
                ? `Use ${invite.email} to join ${invite.organization_name}.`
                : "Free to start, with a live workspace and a sandbox for testing."}
              {adding
                ? " Your current account stays signed in. Switch between them from the top bar."
                : null}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {error ? (
              <p className="mb-4 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <OAuthButtons inviteCode={inviteCode} add={adding} />
            <SignupForm inviteCode={inviteCode} add={adding} inviteRequired={inviteRequired} joining={invite?.email} />
            {/* Someone arriving straight from an invite link never saw
                rootmail.io/beta, so this is their only warning that an
                unfamiliar email from Amazon is coming — and until they click
                it, we cannot send them anything at all. Placed after the form:
                it explains what happens next rather than interrupting the
                thing they came here to do. */}
            {amazonEmail === "required" ? (
              <div className="mt-5 rounded-lg border border-primary/25 bg-primary/5 p-3">
                <p className="text-sm font-medium">Expect one email from Amazon</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  While rootmail is in beta, our email provider asks every new account to confirm its
                  address once, including Google and GitHub signups. It comes from{" "}
                  <span className="font-medium text-foreground">Amazon Web Services</span>, subject
                  &ldquo;Email Address Verification Request&rdquo;. Click the link inside and
                  everything from us arrives normally.
                </p>
              </div>
            ) : amazonEmail === "optional" ? (
              <div className="mt-5 rounded-lg border border-primary/25 bg-primary/5 p-3">
                <p className="text-sm font-medium">You&apos;ll also get one email from Amazon</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  It comes from <span className="font-medium text-foreground">Amazon Web Services</span>,
                  subject &ldquo;Email Address Verification Request&rdquo;. Click its link to send test
                  emails to your own inbox during the beta.
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
        <p className="mt-4 text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            href={adding ? "/login?add=1" : "/login"}
            className="font-medium text-foreground hover:underline"
          >
            Sign in
          </Link>
          {adding ? (
            <>
              {" · "}
              <Link href="/" className="font-medium text-foreground hover:underline">
                Cancel
              </Link>
            </>
          ) : null}
        </p>
    </AuthShell>
  );
}
