"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Loader2, MailCheck } from "lucide-react";
import { keepTyped } from "@/lib/keep-typed";
import { signupWords } from "@/lib/signup-words";
import { subscribeAction, type SubscribeResult } from "./actions";

// The hosted signup form — intentionally dependency-light and calm: this page
// carries the CUSTOMER'S brand (their name, their audience), not rootmail's UI.
export function SignupForm({
  listId,
  orgName,
  confirms,
  redirectUrl,
}: {
  listId: string;
  orgName: string;
  /** They confirm from their inbox before they're added. */
  confirms: boolean;
  redirectUrl: string | null;
}) {
  const [result, setResult] = useState<SubscribeResult | null>(null);
  const [pending, start] = useTransition();

  if (result?.state) {
    const Icon = result.state === "confirm_sent" ? MailCheck : CheckCircle2;
    const { title, body } = signupWords(result.state, { org: orgName, confirms });
    return (
      <div className="text-center">
        <Icon className="mx-auto mb-3 size-10 text-brass-text" />
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{body}</p>
        {result.state === "subscribed" && redirectUrl ? (
          <a
            href={redirectUrl}
            className="mt-4 inline-block rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"
          >
            Continue
          </a>
        ) : null}
      </div>
    );
  }

  return (
    <form
      {...keepTyped}
      action={(fd) =>
        start(async () => {
          setResult(await subscribeAction(listId, fd));
        })
      }
      className="space-y-3"
    >
      <div>
        <label htmlFor="sub-name" className="mb-1 block text-sm font-medium text-foreground">
          Name <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <input
          id="sub-name"
          name="name"
          autoComplete="name"
          className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-base outline-none focus:border-brass-text/60 focus:ring-4 focus:ring-ring/15"
          placeholder="Ada Lovelace"
        />
      </div>
      <div>
        <label htmlFor="sub-email" className="mb-1 block text-sm font-medium text-foreground">
          Email
        </label>
        <input
          id="sub-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          className="w-full rounded-xl border border-input bg-card px-3.5 py-2.5 text-base outline-none focus:border-brass-text/60 focus:ring-4 focus:ring-ring/15"
          placeholder="you@company.com"
        />
      </div>
      {/* Honeypot — visually hidden; bots fill it, humans never see it. */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      {result?.error ? <p className="text-sm text-stopped">{result.error}</p> : null}
      <button
        type="submit"
        disabled={pending}
        className="flex w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-opacity disabled:opacity-60"
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : null} Subscribe
      </button>
    </form>
  );
}
