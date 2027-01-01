"use client";

import { SegmentedControl } from "./segmented-control";
import { type OurSetup, ourSetupLimit } from "@/lib/our-setup";

export type SendsThrough = "own" | "rootmail";

/**
 * Which setup an address or a client sends through. Only shown with an account
 * connected: without one there is nothing to choose. What Rootmail's setup can
 * take today is said here, where it is picked, not after a send is refused.
 */
export function SetupChoice({ value, onChange, ownLabel, ours, disabled, name }: {
  value: SendsThrough;
  onChange: (next: SendsThrough) => void;
  /** "Amazon SES", "Mailgun", "SMTP server" */
  ownLabel: string;
  ours: OurSetup;
  disabled?: boolean;
  /** Posts the choice with a form. */
  name?: string;
}) {
  const limit = ourSetupLimit(ours);
  return (
    <div className="space-y-2">
      <SegmentedControl
        label="Sends through"
        value={value}
        onChange={(next) => { if (!disabled) onChange(next); }}
        options={[{ value: "own", label: `Your ${ownLabel}` }, { value: "rootmail", label: "Rootmail" }]}
        className="w-full max-w-sm"
      />
      {name ? <input type="hidden" name={name} value={value} /> : null}
      {value === "rootmail" && limit ? <p className="text-xs text-muted-foreground">{limit}</p> : null}
    </div>
  );
}
