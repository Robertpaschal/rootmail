"use client";

import { cn } from "@/lib/utils";

/** A moment as `datetime-local` wants it: wall-clock in the reader's own zone. */
export function toLocalInput(d: Date): string {
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Tomorrow at nine: a sensible first offer for anything sent later. */
export function tomorrowMorning(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  return toLocalInput(d);
}

/** What the field holds, as an instant. Null while it isn't a future time. */
export function futureIso(value: string): string | null {
  const d = new Date(value);
  return !value || Number.isNaN(d.getTime()) || d.getTime() <= Date.now() ? null : d.toISOString();
}

/** Pick a time to send. Always says whose clock it is. */
export function WhenField({
  id,
  value,
  onChange,
  className,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  const past = value !== "" && futureIso(value) === null;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <label className="block text-sm font-medium" htmlFor={id}>
        Send at
      </label>
      <input
        id={id}
        type="datetime-local"
        value={value}
        min={toLocalInput(new Date())}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={`${id}-zone`}
        aria-invalid={past || undefined}
        className="h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3.5 text-base outline-none focus-visible:border-brass-text/60 focus-visible:ring-4 focus-visible:ring-ring/15 sm:w-64 sm:text-sm"
      />
      <p id={`${id}-zone`} className={cn("text-xs", past ? "text-destructive" : "text-muted-foreground")}>
        {past ? "That time has passed. Pick a later one." : `Your time, ${Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " ")}.`}
      </p>
    </div>
  );
}
