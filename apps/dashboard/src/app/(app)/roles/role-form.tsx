"use client";

import { useActionState, useEffect, useRef } from "react";
import { Loader2, Plus } from "lucide-react";
import { type RoleFormState, createRole } from "./actions";
import { PERMISSION_NAME } from "@/lib/team";
import { keepTyped } from "@/lib/keep-typed";
import { useRevealClose } from "@/components/app/reveal-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function RoleForm({ permissions }: { permissions: string[] }) {
  const [state, action, pending] = useActionState<RoleFormState | null, FormData>(createRole, null);
  const ref = useRef<HTMLFormElement>(null);
  const closeReveal = useRevealClose();
  useEffect(() => {
    if (state?.ok) {
      ref.current?.reset();
      closeReveal();
    }
  }, [state, closeReveal]);

  return (
    <form {...keepTyped} ref={ref} action={action} className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="name">Role name</Label>
        <Input id="name" name="name" placeholder="Marketer" required />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">What they can do</legend>
        {permissions.map((p) => (
          <label key={p} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="permissions"
              value={p}
              defaultChecked={p === "read"}
              className="mt-0.5 size-4 accent-primary"
            />
            <span>{PERMISSION_NAME[p] ?? p}</span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
        Create role
      </Button>
      {state?.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
    </form>
  );
}
