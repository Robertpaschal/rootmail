"use client";

import { useTransition } from "react";
import { PauseCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { resumeSending } from "./workspace-actions";

/**
 * The account's own mail has been stopped for its bounces or complaints.
 *
 * It sits on every page because nothing they send as themselves will leave, and
 * it carries the way back: a stop with no way to lift it is a support ticket.
 */
export function SendingPausedBanner({
  workspaceId,
  reason,
  hasClients,
}: {
  workspaceId: string;
  reason: string | null;
  hasClients: boolean;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-destructive/10 px-4 py-2.5 text-sm md:px-8">
      <p className="flex min-w-0 flex-1 basis-72 items-start gap-2">
        <PauseCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
        <span>
          <span className="font-medium">Your own sending is paused.</span>{" "}
          <span className="text-muted-foreground">
            {reason ? `${reason} ` : ""}Clean the list that caused it, then start again.
            {hasClients ? " Your clients keep sending." : ""}
          </span>
        </span>
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await resumeSending(workspaceId);
            if (res.error) toast.error(res.error, { duration: 12_000 });
            else toast.success("You can send again.");
          })
        }
      >
        {pending ? "Starting…" : "Start sending again"}
      </Button>
    </div>
  );
}
