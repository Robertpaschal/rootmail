"use client";

import { useState } from "react";
import { Megaphone, Receipt } from "lucide-react";
import { bill, fmt, MODEL, STOPS, usd } from "@/lib/plan-model";

/**
 * Two sliders, who carries it, and a total: how many emails your app
 * sends, how many people you write to. The sums are the ones /pricing does. Deliberately small: one state
 * hook per slider, no animation loop.
 */
export function PriceDial({ ours }: { ours: number | null }) {
  const [si, setSi] = useState<number>(1);
  const [ci, setCi] = useState<number>(0);
  const [own, setOwn] = useState(false);
  const blocks = STOPS.blocks[si];
  const people = STOPS.people[ci];
  const b = bill({ blocks, people, clients: 0, own });
  const [emails, audience] = [b.lines[0].amount, b.lines[1].amount];

  return (
    <div className="mx-auto mt-12 grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] [&>*]:min-w-0">
      <div className="rounded-3xl bg-card p-6 shadow-e2 md:p-8">
        <Slider
          icon={<Receipt className="h-5 w-5" aria-hidden />}
          label="Emails your app sends a month"
          hint="Receipts, resets, alerts"
          value={fmt(blocks ? blocks * MODEL.emails.blockSize : MODEL.free.emailsPerMonth)}
          index={si}
          max={STOPS.blocks.length - 1}
          onChange={setSi}
          free={blocks === 0}
        />
        <div className="my-9" />
        <Slider
          icon={<Megaphone className="h-5 w-5" aria-hidden />}
          label="People you send marketing to"
          hint="Newsletters and campaigns"
          value={fmt(people)}
          index={ci}
          max={STOPS.people.length - 1}
          onChange={setCi}
          free={people <= MODEL.free.people}
        />
        <div className="my-9" />
        <div role="group" aria-label="Who carries it" className="grid grid-cols-2 gap-1 rounded-[1.4rem] bg-well p-1 text-sm font-medium">
          {([true, false] as const).map((o) => (
            <button
              key={String(o)}
              type="button"
              aria-pressed={own === o}
              onClick={() => setOwn(o)}
              className={`press min-h-10 rounded-[1.15rem] px-3 py-2.5 transition-colors duration-interaction ${own === o ? "bg-foreground text-background" : "text-ink-muted hover:text-foreground"}`}
            >
              <span className="block">{o ? "Your provider" : "Our setup"}</span>
              {ours === null ? null : (
                <span className={`mt-0.5 block text-balance text-xs font-normal leading-snug ${own === o ? "text-background/75" : "text-ink-muted"}`}>
                  {o ? "From day one, up to your limit there" : <>For now <span data-fact>{ours}</span> a day, to confirmed inboxes</>}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-plum p-6 text-[hsl(40_33%_96%)] shadow-e2 md:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brass/25 blur-3xl" />
        <div className="relative">
          <p className="text-sm text-white/70">You&apos;d pay</p>
          <p className="mt-2 flex items-baseline gap-2" aria-live="polite">
            <span className="display-num text-6xl leading-none tracking-tight tabular-nums" data-fact>
              {usd(b.monthly)}
            </span>
            <span className="text-white/70">a month</span>
          </p>
          {b.monthly === 0 ? (
            <p className="mt-3 inline-flex rounded-full bg-brass px-3 py-1 text-sm font-semibold text-brass-ink">
              Inside the free plan
            </p>
          ) : (
            <p className="mt-3 text-sm leading-snug text-white/85">
              Paid plans aren&apos;t open yet. Nobody pays during the beta.
            </p>
          )}
        </div>
        <dl className="relative mt-8 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">Emails</dt>
            <dd className="tabular-nums">{emails === 0 ? "Free" : usd(emails)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">People</dt>
            <dd className="tabular-nums">{audience === 0 ? "Free" : usd(audience)}</dd>
          </div>
        </dl>
        <p className="relative pt-3 text-xs text-white/60">{own ? "You pay your provider for delivery. " : ""}{b.paid
            ? `${MODEL.paid.clientsIncluded} clients and your whole team are included.`
            : `${MODEL.free.clients} clients and a team of ${MODEL.free.teamMembers} are included.`}</p>
      </div>
    </div>
  );
}

function Slider({
  icon,
  label,
  hint,
  value,
  index,
  max,
  onChange,
  free,
}: {
  icon: React.ReactNode;
  label: string;
  hint: string;
  value: string;
  index: number;
  max: number;
  onChange: (i: number) => void;
  free: boolean;
}) {
  const pct = (index / max) * 100;
  return (
    <label className="block">
      <span className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-brass-tint text-brass-text">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{label}</span>
          <span className="block text-sm text-ink-muted">{hint}</span>
        </span>
        <span className="text-right">
          <span className="display-num block text-2xl leading-none tabular-nums">{value}</span>
          <span className={`mt-1 block text-xs ${free ? "font-semibold text-foreground" : "text-ink-muted"}`}>{free ? "free" : "paid"}</span>
        </span>
      </span>
      <input
        type="range"
        min={0}
        max={max}
        step={1}
        value={index}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        aria-valuetext={value}
        className="price-range mt-5 w-full"
        style={{ ["--pct" as string]: `${pct}%` }}
      />
    </label>
  );
}
