"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { deleteAccount } from "../actions";

/** The last step: the account's own name, typed out, before the button works. */
export function DeleteAccount({ name }: { name: string }) {
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = typed.trim() === name;

  return (
    <form
      className="max-w-md space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        start(async () => {
          const res = await deleteAccount(typed.trim());
          if (res.error) setError(res.error);
          else window.location.assign("/logout?reason=deleted");
        });
      }}
    >
      <p className="text-sm">
        Every email, person, template and key in {name} goes for good, for everyone on the team. Download everything first if
        you might want it.
      </p>
      <a href="/api/record" download className="inline-block text-sm font-medium underline underline-offset-4 hover:no-underline">
        Download everything
      </a>
      <div className="space-y-1.5">
        <Label htmlFor="confirm-name">Type {name} to confirm</Label>
        <Input id="confirm-name" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" variant="destructive" disabled={!ready || pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : null} Delete this account
      </Button>
    </form>
  );
}
