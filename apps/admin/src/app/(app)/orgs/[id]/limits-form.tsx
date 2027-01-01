"use client";

import { useActionState } from "react";
import { ActionNote } from "@/components/app/action-note";
import { SubmitButton } from "@/components/app/submit-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type LimitsState, setLimits } from "./actions";

/** The two limits that only guard against abuse, raised when a real team needs it. */
export function LimitsForm({ orgId, members, workspaces }: { orgId: string; members: number | null; workspaces: number | null }) {
  const [state, action] = useActionState<LimitsState, FormData>(setLimits, {});
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="orgId" value={orgId} />
      {([["members", "Members", members], ["workspaces", "Workspaces", workspaces]] as const).map(([name, label, value]) => (
        <div key={name} className="space-y-1">
          <Label htmlFor={name} className="text-xs text-muted-foreground">
            {label}
          </Label>
          <Input id={name} name={name} type="number" min="1" max="10000" defaultValue={value ?? ""} className="w-28" required />
        </div>
      ))}
      <SubmitButton variant="outline" pendingLabel="Saving…">
        Save
      </SubmitButton>
      {state.error ? <p className="w-full text-sm text-destructive">{state.error}</p> : null}
      {state.ok ? <ActionNote>Saved. It applies now.</ActionNote> : null}
    </form>
  );
}
