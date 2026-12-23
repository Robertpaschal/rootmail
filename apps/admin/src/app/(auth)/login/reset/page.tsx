import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/app/auth-shell";
import { ResetForm } from "./reset-form";

// The token is in this page's URL. Don't hand it to anything this page links to.
export const metadata: Metadata = { title: "Choose a new staff password", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell
      title=<>Choose a new <em>password</em></>
      description="At least 10 characters. Saving it signs out every staff session for this account."
      footer={
        <Link href="/login/forgot" className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Ask for a new link
        </Link>
      }
    >
      {token ? (
        <ResetForm token={token} />
      ) : (
        <p role="alert" className="rounded-2xl bg-stopped-tint px-4 py-3 text-sm text-stopped">This reset link is incomplete. Ask for a new one.</p>
      )}
    </AuthShell>
  );
}
