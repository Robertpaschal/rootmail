"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/components/app/submit-button";
import type { SupportTicketStatus } from "@/lib/types";
import { replyTicket, type ReplyState, setTicketStatus } from "./actions";
import { ActionNote } from "@/components/app/action-note";

export function ReplyBox({ id, status }: { id: string; status: SupportTicketStatus }) {
  const [state, action] = useActionState<ReplyState, FormData>(replyTicket, {});
  return (
    <div className="panel mx-auto max-w-3xl space-y-3 p-4 sm:p-5">
      <form action={action} className="space-y-2">
        <input type="hidden" name="id" value={id} />
        <textarea
          name="body"
          rows={4}
          required
          placeholder="Write your reply. It is emailed to the customer, and they can answer it."
          className="w-full rounded-2xl border bg-well px-4 py-3 text-base outline-none focus:ring-2 focus:ring-ring"
        />
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingLabel="Sending…">Send reply</SubmitButton>
          {state.error ? <span className="text-sm text-destructive">{state.error}</span> : null}
          {state.ok ? (
            <ActionNote tone="witnessed">Sent · emailed the customer</ActionNote>
          ) : null}
        </div>
      </form>
      <form action={setTicketStatus} className="flex justify-end">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="status" value={status === "open" ? "closed" : "open"} />
        <SubmitButton variant="outline" pendingLabel="Saving…">
          {status === "open" ? "Close ticket" : "Reopen ticket"}
        </SubmitButton>
      </form>
    </div>
  );
}
