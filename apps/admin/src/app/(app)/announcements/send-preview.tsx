"use client";

import { useActionState } from "react";
import { type PreviewState, sendSystemMailPreview } from "./actions";

/** Staff-only: mail yourself one preview (announcement or win-back) to check the real headers. */
export function SendSystemMailPreview() {
  const [state, action, pending] = useActionState<PreviewState, FormData>(sendSystemMailPreview, {});
  return (
    <form action={action} className="panel flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
      <span className="mr-1 text-muted-foreground">Send yourself a preview</span>
      <button name="kind" value="announcement" disabled={pending} className="min-h-10 rounded-full bg-foreground/[0.06] px-4 font-medium ring-1 ring-white/[0.06] transition-colors hover:bg-foreground/[0.1] disabled:opacity-50">
        Announcement
      </button>
      <button name="kind" value="win_back" disabled={pending} className="min-h-10 rounded-full bg-foreground/[0.06] px-4 font-medium ring-1 ring-white/[0.06] transition-colors hover:bg-foreground/[0.1] disabled:opacity-50">
        Win-back
      </button>
      {state.ok ? (
        <span className="text-muted-foreground">
          Queued to {state.to} ({state.usedToday}/{state.cap} today).
        </span>
      ) : state.error ? (
        <span className="text-destructive">{state.error}</span>
      ) : null}
    </form>
  );
}
