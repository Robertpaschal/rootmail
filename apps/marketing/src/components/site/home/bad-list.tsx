"use client";

import { useState } from "react";
import { ChevronRight, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One customer's bad list doesn't stop everyone else: press it and see. The
 * thresholds are the API's: it emails you past 5%, slows past 8%, stops past 10%.
 */
const STAGES = [
  { rate: 0.4, state: "Sending normally", tone: "ok" },
  { rate: 6.0, state: "We email you about it", tone: "warn" },
  { rate: 8.4, state: "Slowed to 60 an hour", tone: "warn" },
  { rate: 11.2, state: "Stopped. Everyone else keeps sending", tone: "stop" },
] as const;
export function BadList() {
  const [step, setStep] = useState(0);
  const s = STAGES[step];
  const others = [
    { name: "sunsetvillas.com", rate: "0.3%" },
    { name: "harbourclinic.com", rate: "0.5%" },
  ];
  return (
    <div className="space-y-3">
      <ul className="mt-3 space-y-2 text-sm">
        {others.map((o) => (
          <li key={o.name} className="rounded-xl bg-card px-2.5 py-2.5 shadow-e1 sm:px-3">
            <div className="flex items-center gap-2 sm:gap-3">
              <span className="size-2 shrink-0 rounded-full bg-foreground/30" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate font-medium">{o.name}</span>
              <span className="shrink-0 font-mono text-[11px] max-sm:tracking-tight sm:text-xs text-ink-muted">{o.rate}<span className="max-[380px]:hidden"> bounced</span></span>
            </div>
            <p className="who-fine mt-1 pl-4 text-xs text-ink-muted sm:pl-5">Sending normally</p>
          </li>
        ))}
        <li
          className={cn(
            "rounded-xl px-2.5 py-2.5 shadow-e1 transition-colors duration-interaction sm:px-3",
            s.tone === "ok" && "bg-card",
            s.tone === "warn" && "bg-acted-tint",
            s.tone === "stop" && "bg-stopped-tint",
          )}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                s.tone === "ok" ? "bg-foreground/30" : s.tone === "warn" ? "bg-acted" : "bg-stopped",
              )}
              aria-hidden="true"
            />
            <span className="min-w-0 flex-1 truncate font-medium">northlakegym.com</span>
            <span className="shrink-0 font-mono text-[11px] max-sm:tracking-tight sm:text-xs">{s.rate.toFixed(1)}%<span className="max-[380px]:hidden"> bounced</span></span>
          </div>
          <p aria-live="polite" className="mt-1 pl-4 text-xs sm:pl-5 font-medium">{s.state}</p>
        </li>
      </ul>
      <button
        type="button"
        onClick={() => setStep((v) => (v + 1) % STAGES.length)}
        className="press inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-full border border-ink/15 bg-card text-[13px] font-semibold hover:border-ink/30 sm:text-sm"
      >
        {step === STAGES.length - 1 ? (
          <><RotateCcw className="size-4" aria-hidden="true" /> Start again</>
        ) : (
          <><ChevronRight className="size-4" aria-hidden="true" /> {step === 0 ? "Northlake uploads a bought list" : "Keep sending to it"}</>
        )}
      </button>
    </div>
  );
}
