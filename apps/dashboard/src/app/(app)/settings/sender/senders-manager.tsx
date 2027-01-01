"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { isPublicMailboxSender, PUBLIC_MAILBOX_SENDER_WARNING } from "@rootmail/core/constants";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, Loader2, MailPlus, Plus, RefreshCw, Star, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SenderIdentity } from "@/lib/types";
import { type SendsThrough, SetupChoice } from "@/components/app/setup-choice";
import type { OurSetup } from "@/lib/our-setup";
import { addSenderAction, checkSenderAction, deleteSenderAction, moveSenderAction, setDefaultSenderAction, type SenderState } from "./actions";
import { askConfirm } from "@/components/app/ask-dialog";
import { keepTyped } from "@/lib/keep-typed";

// Your own from-addresses. Adding one makes Amazon (our email provider) send a
// confirmation link to that mailbox; once clicked, the address appears in
// compose's From menu — and replies go straight to the real inbox. The DEFAULT
// address is what campaigns and quick composes send from when none is named.
// The beta address is offered at the top of the page (beta-lead.tsx), not here.
export function SendersManager({ senders: initialSenders, ownAccount = null, ours }: {
  senders: SenderIdentity[];
  /** The connected account's name. Its provider has already verified its domains, and each address picks between it and Rootmail. */
  ownAccount?: string | null;
  ours: OurSetup;
}) {
  const [senders, setSenders] = useState(initialSenders);
  useEffect(() => setSenders(initialSenders), [initialSenders]);
  const [state, action] = useActionState<SenderState, FormData>(addSenderAction, {});
  const [rowError, setRowError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const reduce = useReducedMotion();
  // The form NEVER opens itself — not even with zero addresses on file. An open
  // form is a demand; an empty state with a button is an invitation, and it
  // leaves room to say what the thing is for first.
  const [adding, setAdding] = useState(false);
  const [email, setEmail] = useState("");
  const [through, setThrough] = useState<SendsThrough>("own");

  // A successful add puts the form away — the new row below is the confirmation.
  useEffect(() => {
    if (state.ok) setAdding(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const verified = senders.filter((s) => s.status === "verified");
  const hasDefault = verified.some((s) => s.is_default);

  const check = (id: string) =>
    start(async () => {
      setRowError(null);
      const res = await checkSenderAction(id);
      if (res.error) setRowError(res.error);
      else if (res.status !== "verified") {
        setRowError("Not confirmed yet. Click the link in the email we sent, then check again.");
      }
    });

  const move = (s: SenderIdentity) =>
    start(async () => {
      setRowError(null);
      const res = await moveSenderAction(s.id, s.sends_through === "own" ? "rootmail" : "own");
      if (res.error) setRowError(res.error);
    });

  const makeDefault = (id: string) =>
    start(async () => {
      setRowError(null);
      const res = await setDefaultSenderAction(id);
      if (res.error) setRowError(res.error);
    });

  const remove = async (id: string, email: string) => {
    if (!(await askConfirm({ title: `Remove ${email}?`, body: "Emails set to go out from this address stop sending.", action: "Remove address", danger: true }))) return;
    start(async () => {
      setRowError(null);
      const res = await deleteSenderAction(id);
      if (res.error) setRowError(res.error);
    });
  };

  return (
    <div className="space-y-4">
      {ownAccount && !senders.some((s) => s.sends_through === "rootmail") && through === "own" ? null : <p className="text-sm text-muted-foreground">Confirming an address shows it&apos;s yours. To have your own domain sign the mail too, add it under <Link href="/sub-tenants" className="text-foreground underline underline-offset-4">Client domains</Link> or through your own provider.</p>}
      {senders.some(s => isPublicMailboxSender(s.email)) || isPublicMailboxSender(email) ? <p role="note" className="rounded-lg border p-3 text-sm">{PUBLIC_MAILBOX_SENDER_WARNING}</p> : null}
      {senders.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {senders.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1 max-sm:basis-full">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 break-all text-sm font-medium">
                  {s.display_name ? `${s.display_name} · ${s.email}` : s.email}
                  {s.is_default ? (
                    <Badge variant="secondary" className="gap-1"><Star className="size-3 fill-current" /> Default</Badge>
                  ) : null}
                </p>
                {s.status === "pending" ? (
                  <p className="text-xs text-muted-foreground">
                    It has an email with a link to press. Press it, then check here.
                  </p>
                ) : s.is_default ? (
                  <p className="text-xs text-muted-foreground">Campaigns and sequences go out from this address, and new emails start with it.</p>
                ) : null}
                {ownAccount ? (
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Through {s.sends_through === "rootmail" ? "Rootmail" : `your ${ownAccount}`}
                    {/^beta\+/.test(s.email) ? null : (
                      <>
                        {" · "}
                        <button type="button" disabled={pending} onClick={() => move(s)} className="text-foreground underline underline-offset-4 hover:no-underline disabled:opacity-60">
                          {s.sends_through === "rootmail" ? `Use your ${ownAccount}` : "Use Rootmail"}
                        </button>
                      </>
                    )}
                  </p>
                ) : null}
              </div>
              <Badge variant={s.status === "verified" ? "on" : "warning"}>
                {s.status === "verified" ? "Confirmed" : "Waiting"}
              </Badge>
              {s.status === "pending" ? (
                <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => check(s.id)}>
                  {pending ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
                  Check
                </Button>
              ) : !s.is_default ? (
                <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => makeDefault(s.id)}>
                  <Check className="size-3.5" /> Make default
                </Button>
              ) : null}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                aria-label={`Remove ${s.email}`}
                className="text-muted-foreground hover:text-destructive"
                onClick={() => remove(s.id, s.email)}
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {verified.length > 0 && !hasDefault ? (
        <p className="text-xs text-muted-foreground">
          No default yet. The oldest confirmed address is used until you pick one.
        </p>
      ) : null}
      {rowError ? <p className="text-sm text-destructive">{rowError}</p> : null}

      {senders.length === 0 && !adding ? (
        <div className="rounded-lg border border-dashed px-4 py-8 text-center">
          <p className="text-sm font-medium">No sending address yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Add one people will recognise, like hello@yourcompany.com. It can send as soon as it&apos;s confirmed.
          </p>
          <Button type="button" size="sm" className="mt-4" onClick={() => setAdding(true)}>
            <MailPlus className="size-4" /> Add your first address
          </Button>
        </div>
      ) : null}

      {senders.length > 0 && !adding ? (
        <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
          <Plus className="size-4" /> Add another address
        </Button>
      ) : null}

      <AnimatePresence initial={false}>
        {adding ? (
          <motion.div
            key="add-form"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={reduce ? { duration: 0 } : { height: { type: "spring", stiffness: 380, damping: 34 }, opacity: { duration: 0.16 } }}
            className="overflow-hidden"
          >
            <form {...keepTyped} action={action} className="flex flex-wrap items-end gap-3">
              {ownAccount ? (
                <div className="w-full">
                  <SetupChoice value={through} onChange={setThrough} ownLabel={ownAccount} ours={ours} name="sends_through" />
                </div>
              ) : null}
              <div className="space-y-1.5 max-sm:w-full">
                <Label htmlFor="snd-email">Email address</Label>
                <Input id="snd-email" name="email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="hello@yourcompany.com" className="max-sm:w-full w-64" required />
              </div>
              <div className="space-y-1.5 max-sm:w-full">
                <Label htmlFor="snd-name">Display name</Label>
                <Input id="snd-name" name="display_name" placeholder="Acme (optional)" className="max-sm:w-full w-44" />
              </div>
              <AddButton />
              <button
                type="button"
                onClick={() => setAdding(false)}
                className="pb-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </button>
            </form>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {state.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
      {state.ok ? (
        <p className="text-sm text-foreground">
          {state.pending ? "Added. A confirmation email is on its way." : "Added. It's ready to use."}
        </p>
      ) : null}
    </div>
  );
}

function AddButton() {
  return (
    <Button type="submit" size="sm">
      <MailPlus className="size-4" /> Add address
    </Button>
  );
}
