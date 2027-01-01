import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm } from "@/components/app/action-form";
import { AuthShell } from "@/components/app/auth-shell";
import { SubmitButton } from "@/components/app/submit-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/rootmail";
import { getSessionToken } from "@/lib/session";
import type { InvitationPreview } from "@/lib/types";
import { acceptInvite, signInFirst } from "./actions";

export const metadata: Metadata = { title: "Join a team", robots: { index: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

const ROLE: Record<string, string> = { owner: "an owner", admin: "an admin", member: "a member" };

function Door({ token, door, children, quiet = false }: { token: string; door: string; children: React.ReactNode; quiet?: boolean }) {
  return (
    <form action={signInFirst}>
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="door" value={door} />
      <SubmitButton variant={quiet ? "outline" : "default"} className="w-full">
        {children}
      </SubmitButton>
    </form>
  );
}

// Reached from an invitation, signed in or not. Opening it spends nothing: the
// team is joined only on the button.
export default async function AcceptInvitePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  let invite: InvitationPreview | null = null;
  if (token) invite = await api.previewInvitation(token).catch(() => null);
  const me = invite && (await getSessionToken()) ? await api.me().catch(() => null) : null;

  if (!invite) {
    return (
      <AuthShell>
        <Card>
          <CardHeader>
            <CardTitle className="text-[1.75rem] leading-tight tracking-[-0.03em]">This invitation is closed</CardTitle>
            <CardDescription>
              It has been used, withdrawn or has expired. Ask whoever invited you for a new link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Link href="/" className="text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline">
              Go to rootmail
            </Link>
          </CardContent>
        </Card>
      </AuthShell>
    );
  }

  const mine = me?.user.email.toLowerCase() === invite.email.toLowerCase();
  return (
    <AuthShell>
      <Card>
        <CardHeader>
          <CardTitle className="break-words text-[1.75rem] leading-tight tracking-[-0.03em]">Join {invite.organization_name}</CardTitle>
          <CardDescription>
            {invite.inviter_name ?? "Someone on the team"} invited{" "}
            <span className="font-medium text-foreground">{invite.email}</span> as {ROLE[invite.role] ?? "a member"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {mine ? (
            <ActionForm action={acceptInvite} className="block">
              <input type="hidden" name="token" value={token} />
              <SubmitButton className="w-full">Join the team</SubmitButton>
            </ActionForm>
          ) : me ? (
            <>
              <p className="text-sm text-muted-foreground">
                You&apos;re signed in as {me.user.email}. Use {invite.email} to join. Both stay signed in.
              </p>
              <Door token={token} door="switch">Sign in as {invite.email}</Door>
            </>
          ) : (
            <>
              <Door token={token} door="signup">Create your account</Door>
              <Door token={token} door="login" quiet>I already have one</Door>
            </>
          )}
        </CardContent>
      </Card>
    </AuthShell>
  );
}
