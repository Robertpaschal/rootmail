"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { EXTRA_EMAIL_CENTS_PER_1000, formatUsd } from "@rootmail/core/pricing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { setSpendingLimit } from "./actions";

/** The most extra emails can add to a month. Three plain choices, one of them a number. */
export function SpendingLimit({ cents, defaultCents, isDefault }: { cents: number; defaultCents: number; isDefault: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const current = isDefault ? "default" : cents === 0 ? "off" : "own";
  const [choice, setChoice] = useState<"default" | "off" | "own">(current);
  const [dollars, setDollars] = useState(String(Math.round((isDefault ? defaultCents * 2 : cents || defaultCents) / 100)));
  const own = Math.max(0, Math.round(Number(dollars) || 0)) * 100;
  const wanted = choice === "default" ? null : choice === "off" ? 0 : own;
  const changed = choice !== current || (choice === "own" && own !== cents);
  const effective = wanted ?? defaultCents;
  const emails = Math.floor(effective / EXTRA_EMAIL_CENTS_PER_1000) * 1_000;

  const save = () =>
    start(async () => {
      const res = await setSpendingLimit(wanted);
      if (!res.ok) return void toast.error(res.error);
      toast.success(wanted === 0 ? "Extra emails are off." : `Extra emails stop at ${formatUsd(effective)} a month.`);
      router.refresh();
    });

  const options = [
    { id: "default" as const, label: `Up to ${formatUsd(defaultCents)}` },
    { id: "own" as const, label: "My limit" },
    { id: "off" as const, label: "Off" },
  ];
  return (
    <div>
      <div role="radiogroup" aria-label="Spending limit" className="grid grid-cols-3 gap-1 rounded-full bg-well p-1">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={choice === o.id}
            onClick={() => setChoice(o.id)}
            className={cn(
              "min-h-10 whitespace-nowrap rounded-full px-1 text-[13px] font-medium transition-colors min-[360px]:text-sm",
              choice === o.id ? "bg-card text-foreground shadow-e1" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
      {choice === "own" ? (
        <label className="mt-4 flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Stop at $</span>
          <Input
            inputMode="numeric"
            value={dollars}
            onChange={(e) => setDollars(e.target.value.replace(/[^0-9]/g, ""))}
            className="w-28 text-base tabular-nums"
            aria-label="Dollars a month"
          />
          <span className="text-muted-foreground">a month</span>
        </label>
      ) : null}
      <p className="mt-4 text-sm text-muted-foreground">
        {emails > 0
          ? `Room for ${emails.toLocaleString("en-US")} emails past your plan, at ${formatUsd(EXTRA_EMAIL_CENTS_PER_1000)} for 1,000. You only pay for the ones you send.`
          : "Emails stop when your plan is used up, until the 1st."}
      </p>
      {changed ? (
        <Button size="sm" className="mt-4" onClick={save} disabled={pending || (choice === "own" && own === 0)}>
          {pending ? "Saving…" : "Save limit"}
        </Button>
      ) : null}
    </div>
  );
}
