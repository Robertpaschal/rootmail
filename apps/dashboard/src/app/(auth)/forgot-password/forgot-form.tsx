"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Loader2, Mail } from "lucide-react";
import { forgotPassword, type AuthState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ForgotForm({ email }: { email?: string }) {
  const [state, action, pending] = useActionState<AuthState | null, FormData>(forgotPassword, null);

  if (state?.sent) {
    return (
      <div className="space-y-4" role="status">
        <p className="text-sm text-muted-foreground">
          If <span className="font-medium text-foreground">{state.email}</span> has a rootmail account with a password, a link
          is on its way. It works for an hour. Check spam too.
        </p>
        {state.confirmFirst ? (
          <div className="rounded-2xl bg-ink/[0.035] p-4 text-sm">
            <p className="font-medium">Got an email from Amazon instead?</p>
            <p className="mt-1 text-muted-foreground">
              While we&apos;re in beta, Amazon asks new inboxes to confirm once. Click the link in it, then ask for your
              reset link again.
            </p>
            <form action={action} className="mt-3">
              <input type="hidden" name="email" value={state.email} />
              <Button type="submit" variant="outline" size="sm" disabled={pending}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : null}
                {pending ? "Sending…" : "Send it again"}
              </Button>
            </form>
          </div>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Signed up with Google or GitHub? There&apos;s no password to reset, use the same button to{" "}
          <Link href="/login" className="font-medium text-foreground hover:underline">
            sign in
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" autoFocus required defaultValue={state?.email ?? email} />
      </div>
      {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />}
        {pending ? "Sending…" : "Send reset link"}
      </Button>
    </form>
  );
}
