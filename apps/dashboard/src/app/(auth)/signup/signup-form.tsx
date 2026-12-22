"use client";

import { useActionState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { signup, type AuthState } from "../actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SignupForm({
  inviteCode,
  add = false,
  inviteRequired = true,
}: {
  inviteCode?: string;
  add?: boolean;
  inviteRequired?: boolean;
}) {
  const [state, formAction, pending] = useActionState<AuthState | null, FormData>(signup, null);

  return (
    <form action={formAction} className="space-y-4">
      {/* Multi-account: keep the account already signed in rather than replacing
          it. The invite code below is unaffected — creating a NEW account still
          needs one while the beta is on, whichever door it comes through. */}
      {add ? <input type="hidden" name="add" value="1" /> : null}
      {/* Closed beta: the code is how you got here, so it is asked for first
          rather than buried under the password. Once the API stops requiring
          one (open try-out, or the beta ending) the field goes away, because a
          stranger has no code and should not be told they need one. A code that
          arrived on the link still rides along, so an invited tester keeps the
          seat it reserved. */}
      {inviteRequired ? (
        <div className="space-y-2">
          <Label htmlFor="invite_code">Invite code</Label>
          <Input id="invite_code" name="invite_code" placeholder="beta-XXXXXXXX" defaultValue={inviteCode} autoCapitalize="off" spellCheck={false} />
          <p className="text-xs text-muted-foreground">
            rootmail is in closed beta. Don&apos;t have one?{" "}
            <a href="https://rootmail.io/beta" className="underline underline-offset-2">Ask for access</a>.
          </p>
        </div>
      ) : inviteCode ? (
        <input type="hidden" name="invite_code" value={inviteCode} />
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="name">Name</Label>
        <Input id="name" name="name" autoComplete="name" placeholder="Ada Lovelace" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="organization_name">Organization</Label>
        <Input id="organization_name" name="organization_name" placeholder="Ada Labs" />
      </div>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="new-password"
          placeholder="At least 8 characters"
          required
        />
      </div>
      {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
        {pending ? "Creating…" : "Create account"}
      </Button>
    </form>
  );
}
