"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Loader2,
  Mail,
  MailX,
  Moon,
  Play,
  ShieldAlert,
} from "lucide-react";
import { runTestSend, resetTestRecipients } from "./actions";
import { Button } from "@/components/ui/button";
import { OUTCOME_LABEL, SCENARIO } from "@/lib/test-outcomes";
import type { TestRecipient } from "@/lib/types";

const ICONS: Record<TestRecipient["outcome"], typeof Mail> = {
  delivered: Mail,
  bounced: MailX,
  complained: ShieldAlert,
  suppressed: Ban,
  delivered_ooto: Moon,
};

function CopyAddress({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        void navigator.clipboard.writeText(email);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }}
      className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 font-mono text-[12.5px] text-muted-foreground transition-colors hover:bg-muted"
      title="Copy address"
    >
      <span className="truncate">{email}</span>
      {copied ? <Check className="size-3 shrink-0 text-brass-text" /> : <Copy className="size-3 shrink-0" />}
    </button>
  );
}

/** One card per ending, and a button that sends a real email to an address that always ends that way. */
export function Scenarios({ recipients, blocked }: { recipients: TestRecipient[]; blocked: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [resetting, startReset] = useTransition();

  const run = async (r: TestRecipient) => {
    setBusy(r.slug);
    setError(null);
    setResetMsg(null);
    const err = await runTestSend({ to: r.email, label: SCENARIO[r.outcome].title });
    setBusy(null);
    if (err) return setError(err);
    setDone(r.slug);
    setTimeout(() => setDone(null), 5000);
    router.refresh();
  };

  return (
    <div className="space-y-3">
      <AnimatePresence>
        {resetMsg ? (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="text-xs text-muted-foreground"
          >
            {resetMsg}
          </motion.p>
        ) : null}
        {error ? (
          <motion.p
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="flex items-center gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            <AlertTriangle className="size-3.5 shrink-0" /> {error}
          </motion.p>
        ) : null}
      </AnimatePresence>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {recipients.map((r) => {
          const Icon = ICONS[r.outcome] ?? Mail;
          return (
            <motion.div
              key={r.slug}
              whileHover={{ y: -2 }}
              transition={{ type: "spring", stiffness: 400, damping: 30 }}
              className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-e1"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brass-tint text-brass-text">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold leading-tight">{SCENARIO[r.outcome].title}</p>
                  <p className="mt-1 text-sm leading-snug text-muted-foreground">{SCENARIO[r.outcome].body}</p>
                </div>
              </div>

              <CopyAddress email={r.email} />

              <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                <span className="text-[12.5px] font-medium text-muted-foreground">
                  Ends as <span className="text-foreground">{OUTCOME_LABEL[r.outcome]}</span>
                </span>
                <Button
                  size="sm"
                  variant={done === r.slug ? "secondary" : "outline"}
                  disabled={busy != null || blocked}
                  onClick={() => void run(r)}
                >
                  {busy === r.slug ? (
                    <>
                      <Loader2 className="size-3.5 animate-spin" /> Sending
                    </>
                  ) : done === r.slug ? (
                    <>
                      <Check className="size-3.5 text-brass-text" /> Sent
                    </>
                  ) : (
                    <>
                      <Play className="size-3.5" /> Run
                    </>
                  )}
                </Button>
              </div>
            </motion.div>
          );
        })}
      </div>

      <p className="pt-1 text-sm text-muted-foreground">
        A bounce or a complaint puts the test address on your do-not-send list.{" "}
        <button
          type="button"
          disabled={resetting}
          onClick={() =>
            startReset(async () => {
              const res = await resetTestRecipients();
              setResetMsg(
                "error" in res
                  ? res.error
                  : res.cleared === 0
                    ? "Nothing to clear, they can all be run."
                    : `Cleared ${res.cleared}. You can run ${res.cleared === 1 ? "it" : "them"} again.`,
              );
              router.refresh();
            })
          }
          className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:no-underline disabled:opacity-60"
        >
          {resetting ? <Loader2 className="size-3.5 animate-spin" /> : null}
          Clear them
        </button>{" "}
        to run one again.
      </p>
    </div>
  );
}
