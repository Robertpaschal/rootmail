"use client";

import { useState, useTransition } from "react";
import { UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { createImpersonationLink } from "./actions";

/** Opens the customer's dashboard as this member in a new tab. The outcome is said beside the button. */
export function ImpersonateButton({ userId, email }: { userId: string; email: string }) {
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await createImpersonationLink(userId);
            if ("url" in res) {
              setNote({ ok: true, text: `Opened the dashboard as ${email}` });
              window.open(res.url, "_blank", "noopener");
            } else {
              setNote({ ok: false, text: res.error });
            }
          })
        }
      >
        <UserCog className="size-3.5" />
        {pending ? "Starting…" : "Impersonate"}
      </Button>
      {note ? (
        <span role="status" className={note.ok ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
          {note.text}
        </span>
      ) : null}
    </span>
  );
}
