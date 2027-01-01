"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, RefreshCw, ArrowRight } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SendingAccess } from "@/lib/types";
import { addTestInbox, refreshTestInboxes, removeTestInbox, prepareBetaAudience } from "./actions";

export function TestInboxes({ initial, email, beta, error: initialError }: {
  initial: SendingAccess | null; email: string; beta: boolean; error?: string;
}) {
  const [access, setAccess] = useState(initial);
  const [address, setAddress] = useState(email);
  const [error, setError] = useState(initialError ?? "");
  const [notice, setNotice] = useState("");
  const [audience, setAudience] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ready = access?.data.filter(r => r.status === "verified") ?? [];

  function run(action: typeof refreshTestInboxes) {
    setError(""); setNotice("");
    startTransition(async () => {
      const result = await action();
      if ("error" in result) setError(result.error);
      else { setAccess(result.access); setNotice(result.message ?? "Up to date."); }
    });
  }

  return (
    <section id="test-inboxes" className="scroll-mt-28 rounded-2xl border bg-card p-5 shadow-e1">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Test inboxes</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Send your real email to yourself or a teammate, and answer it to see the reply come in.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={pending} onClick={() => run(refreshTestInboxes)}>
          <RefreshCw className="size-4" /> {pending ? "Checking…" : "Check again"}
        </Button>
      </div>
      {access?.rootmail_required ? (
        <>
          <p className="mt-4 text-sm text-muted-foreground">
            {access.own_provider
              ? "Your own provider sends to anyone. Rootmail's setup only reaches people who have confirmed their inbox, for now."
              : "For now, Rootmail's setup only reaches people who have confirmed their inbox."}{" "}
            They get one email from Amazon Web Services with a link to press.
          </p>
          <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); run(() => addTestInbox(address)); }}>
            <label className="min-w-0 flex-1 basis-56 text-sm font-medium">
              Inbox to test with
              <Input className="mt-1.5" type="email" autoComplete="email" required value={address} onChange={e => setAddress(e.target.value)} placeholder="you@company.com" />
            </label>
            <Button disabled={pending || !address.trim()} type="submit">Send the link</Button>
          </form>
          <p className="mt-2 text-xs text-muted-foreground">If the Amazon email hasn&apos;t come, look in spam.</p>
        </>
      ) : access ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {access.sandbox ? "Nothing leaves the sandbox. Go back to your workspace to reach a real inbox."
            : "Your mail goes to anyone, so there is nobody to confirm first."}
        </p>
      ) : null}
      {error ? <p role="alert" className="mt-3 text-sm text-destructive">{error}</p> : null}
      {access?.verification_unavailable ? <p role="alert" className="mt-3 text-sm text-destructive">Amazon didn&apos;t answer, so an inbox below may already be confirmed. Press Check again in a minute.</p> : null}
      {notice ? <p role="status" className="mt-3 text-sm text-muted-foreground">{notice}</p> : null}
      {access?.data.length ? (
        <ul className="mt-4 space-y-2">
          {access.data.map(inbox => (
            <li key={inbox.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink/[0.035] px-4 py-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-medium">{inbox.email}</p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  {inbox.status === "verified" ? <CheckCircle2 className="size-3.5 text-brass-text" /> : <Clock3 className="size-3.5" />}
                  {inbox.status === "verified" ? "Confirmed" : "Waiting for them to press the link"}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {inbox.status === "verified" && !access.sandbox ? (
                  <Link className="text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline" href={`/messages/new?to=${encodeURIComponent(inbox.email)}`}>Write an email <ArrowRight className="inline size-3" /></Link>
                ) : null}
                <button type="button" className="text-xs text-muted-foreground hover:underline disabled:opacity-50" disabled={pending} aria-label={`Remove ${inbox.email} from test inboxes`}
                  onClick={() => run(() => removeTestInbox(inbox.id))}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {beta && access && !access.sandbox ? (
        <div className="mt-6">
          <h3 className="text-sm font-semibold">Practise a campaign</h3>
          <p className="mt-1 text-sm text-muted-foreground">An audience of your own inbox and the test addresses below.</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="outline" size="sm" disabled={pending} onClick={() => {
              setError(""); startTransition(async () => {
                const result = await prepareBetaAudience();
                if ("error" in result) setError(result.error);
                else {
                  setAudience(result.list_id);
                  const refreshed = await refreshTestInboxes();
                  if ("error" in refreshed) setError(refreshed.error);
                  else setAccess(refreshed.access);
                  setNotice("The audience is ready.");
                }
              });
            }}>Make the audience</Button>
            {audience ? <Link className="text-sm text-foreground underline underline-offset-4 hover:no-underline" href={`/lists/${audience}`}>Open it <ArrowRight className="inline size-3" /></Link> : null}
            {ready.length || !access.required ? <Link href="/campaigns/new" className={buttonVariants({ variant: "ghost", size: "sm" })}>Build a campaign <ArrowRight className="size-4" /></Link> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
