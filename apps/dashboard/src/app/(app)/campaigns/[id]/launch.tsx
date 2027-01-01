"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { AlertTriangle, ArrowRight, CalendarClock, Check, Loader2, Send } from "lucide-react";
import { cancelCampaign, sendCampaign } from "../actions";
import { PostalAddress } from "../../settings/sender/postal-address";
import { Button, buttonVariants } from "@/components/ui/button";
import { LocalTime } from "@/components/app/local-time";
import { SendActivity } from "@/components/app/send-activity";
import { futureIso, toLocalInput, tomorrowMorning, WhenField } from "@/components/app/when-field";
import { cn } from "@/lib/utils";
import { CAMPAIGN_JOURNEY, type CampaignPhase } from "../phase";

/**
 * Everything between "I have a draft" and "it's gone out".
 *
 * The detail page previously offered a bare "Send now" that was always enabled
 * on a draft, and an action that swallowed its own errors — so pressing the most
 * consequential button in the product could do nothing at all, silently. Three
 * things missing, all of them context:
 *
 *  • WHAT'S LEFT. A campaign isn't sendable until it has an audience, something
 *    to say, and an address to say it from. Those were checked server-side and
 *    the failure was thrown away. They're checked here, named, and each links to
 *    the page that fixes it.
 *  • HOW MANY PEOPLE. "Send now" never said who it was about to email. A number
 *    is the difference between a button and a decision.
 *  • THAT IT'S FINAL. Mail can't be unsent. One confirm step, showing the count
 *    and the from-address one last time.
 */

export interface Blocker {
  what: string;
  /** Where it is fixed, or the fix itself when it fits right here. */
  fix: { href: string; label: string } | "postal-address";
}

const EASE = { type: "spring" as const, stiffness: 380, damping: 34, mass: 0.7 };
const quiet = "inline-flex min-h-9 items-center rounded-full px-3 text-sm text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground disabled:opacity-60";

export function LaunchPanel({
  campaignId,
  audienceSize,
  fromLabel,
  blockers,
  scheduledAt,
  cancelled,
}: {
  campaignId: string;
  /** How many people this send resolves to right now. */
  audienceSize: number;
  fromLabel: string;
  blockers: Blocker[];
  /** Set when it is on the clock. */
  scheduledAt: string | null;
  cancelled: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "confirm" | "schedule">("idle");
  const [when, setWhen] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const ready = blockers.length === 0 && audienceSize > 0;
  const people = `${audienceSize.toLocaleString("en-US")} ${audienceSize === 1 ? "person" : "people"}`;

  const run = (task: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const res = await task();
      if (res.error) setError(res.error);
      else setStep("idle");
      // The page revalidates: a campaign that has gone takes this panel with it.
    });
  const pickTime = () => {
    setWhen(scheduledAt ? toLocalInput(new Date(scheduledAt)) : tomorrowMorning());
    setStep("schedule");
  };

  return (
    <section aria-label="Send" className="mb-6 space-y-4 rounded-2xl bg-card p-5 shadow-e1">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-64">
          <p className="text-base font-semibold">
            {scheduledAt ? (
              <>Goes out <LocalTime iso={scheduledAt} /></>
            ) : !ready ? (
              "Not ready yet"
            ) : cancelled ? (
              "Stopped before it went out"
            ) : (
              "Ready to send"
            )}
          </p>
          <p className="mt-0.5 break-words text-sm text-muted-foreground">
            {audienceSize > 0 ? (
              <>
                To <span className="font-medium text-foreground">{people}</span>, from {fromLabel}.
              </>
            ) : (
              "Nobody matches this campaign's audience yet."
            )}
          </p>
        </div>

        {step === "idle" ? (
          scheduledAt ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" disabled={pending} onClick={pickTime}>
                <CalendarClock /> Change time
              </Button>
              <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => cancelCampaign(campaignId))}>
                {pending ? <Loader2 className="animate-spin" /> : null}
                Cancel this send
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" disabled={!ready} onClick={() => setStep("confirm")}>
                <Send /> Send this campaign
              </Button>
              {ready ? (
                <Button size="sm" variant="outline" onClick={pickTime}>
                  <CalendarClock /> Schedule
                </Button>
              ) : null}
            </div>
          )
        ) : step === "confirm" ? (
          <div className="ui-content-enter flex flex-wrap items-center gap-2">
            <span className="text-sm">Email {people}? This can&apos;t be undone.</span>
            <Button size="sm" aria-busy={pending} disabled={pending} onClick={() => run(() => sendCampaign(campaignId))}>
              <SendActivity pending={pending} />
              {pending ? "Sending…" : "Yes, send it"}
            </Button>
            <button type="button" className={quiet} disabled={pending} onClick={() => setStep("idle")}>
              Not yet
            </button>
          </div>
        ) : null}
      </div>

      {step === "schedule" ? (
        <form
          className="ui-content-enter flex flex-wrap items-start gap-x-3 gap-y-3 rounded-xl bg-muted/50 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const at = futureIso(when);
            if (at) run(() => sendCampaign(campaignId, at));
          }}
        >
          <WhenField id="cmp-when" value={when} onChange={setWhen} className="w-full sm:w-auto" />
          <div className="flex items-center gap-1 sm:pt-[1.65rem]">
            <Button type="submit" className="h-11" aria-busy={pending} disabled={pending || !futureIso(when)}>
              {pending ? <Loader2 className="animate-spin" /> : null}
              {scheduledAt ? "Move it" : "Schedule it"}
            </Button>
            <button type="button" className={quiet} disabled={pending} onClick={() => setStep("idle")}>
              {scheduledAt ? "Keep the old time" : "Not now"}
            </button>
          </div>
        </form>
      ) : null}

      {/* What's standing in the way, each with the fix beside it. */}
      {blockers.length > 0 ? (
        <ul className="space-y-2">
          {blockers.map((b) => (
            <li key={b.what} className="rounded-xl bg-acted-tint/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 flex-1 basis-56 items-start gap-2.5 text-sm">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-acted" />
                  {b.what}
                </span>
                {b.fix === "postal-address" ? null : (
                  <Link href={b.fix.href} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    {b.fix.label} <ArrowRight />
                  </Link>
                )}
              </div>
              {b.fix === "postal-address" ? (
                <div className="mt-3">
                  <PostalAddress initial="" focus={false} onSaved={() => router.refresh()} />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {error ? (
        <p role="alert" className="rounded-xl bg-destructive/[0.07] p-4 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}

/**
 * The whole life of a campaign, as one rail — used on BOTH the new-campaign
 * screen and the campaign itself.
 *
 * It used to start at "Draft", which quietly said that creating a campaign
 * happened somewhere outside the flow: you filled in a separate form, got
 * redirected, and only then saw a progress rail — as if the journey began after
 * the work. Building it IS the first half. One rail, six marks, shown from the
 * moment you start.
 */
export function CampaignJourney({ phase }: { phase: CampaignPhase }) {
  const reduce = useReducedMotion();
  const at = CAMPAIGN_JOURNEY.indexOf(phase);

  return (
    <ol aria-label="Campaign progress" className="mb-6 flex flex-wrap items-center gap-x-2 gap-y-2 text-sm">
      {CAMPAIGN_JOURNEY.map((s, i) => {
        const done = i < at;
        const now = i === at;
        return (
          <li key={s} aria-current={now ? "step" : undefined} className="flex items-center gap-2">
            <motion.span
              initial={false}
              animate={{ scale: now && !reduce ? 1.04 : 1 }}
              transition={reduce ? { duration: 0 } : EASE}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium",
                now && "bg-primary text-primary-foreground",
                done && "bg-brass-tint text-brass-text",
                !now && !done && "bg-muted text-muted-foreground",
              )}
            >
              {done ? <Check className="size-3" /> : null}
              {s}
            </motion.span>
            {i < CAMPAIGN_JOURNEY.length - 1 ? <span aria-hidden="true" className="text-muted-foreground">→</span> : null}
          </li>
        );
      })}
    </ol>
  );
}
