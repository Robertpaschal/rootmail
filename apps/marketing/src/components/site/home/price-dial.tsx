"use client";

import { useState } from "react";
import { Receipt, Users } from "lucide-react";
import { bill, fmt, MODEL, STOPS, usd } from "@/lib/plan-model";

/**
 * Two sliders, whose account it goes through, and a total: how many emails your
 * product sends and how many customers it sends for. The sums are the ones
 * /pricing does. Deliberately small: one state hook per control, no animation
 * loop.
 */
export function PriceDial() {
  const [si, setSi] = useState<number>(2);
  const [ci, setCi] = useState<number>(3);
  const [own, setOwn] = useState(true);
  const blocks = STOPS.blocks[si];
  const clients = STOPS.clients[ci + 1];
  const b = bill({ blocks, people: 0, clients, own });
  const [emails, customers] = [b.lines[0].amount, b.lines[2].amount];

  return (
    <div className="mx-auto mt-12 grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] [&>*]:min-w-0">
      <div className="rounded-3xl bg-card p-6 shadow-e2 md:p-8">
        <Slider
          icon={<Receipt className="h-5 w-5" aria-hidden />}
          label="Emails your product sends a month"
          hint="Receipts, resets, alerts"
          value={fmt(blocks || b.needsBlockForClients ? Math.max(1, blocks) * MODEL.emails.blockSize : MODEL.free.emailsPerMonth)}
          index={si}
          max={STOPS.blocks.length - 1}
          onChange={setSi}
          free={blocks === 0 && !b.needsBlockForClients}
        />
        <div className="my-9" />
        <Slider
          icon={<Users className="h-5 w-5" aria-hidden />}
          label="Customers you send for"
          hint="Each with their own domain"
          value={fmt(clients)}
          index={ci}
          max={STOPS.clients.length - 2}
          onChange={setCi}
          free={customers === 0}
        />
        <div className="my-9" />
        <div role="group" aria-label="Whose account it goes through" className="grid grid-cols-2 gap-1 rounded-full bg-well p-1 text-sm font-medium">
          {([true, false] as const).map((o) => (
            <button
              key={String(o)}
              type="button"
              aria-pressed={own === o}
              onClick={() => setOwn(o)}
              className={`press min-h-10 rounded-full px-3 transition-colors duration-interaction ${own === o ? "bg-foreground text-background" : "text-ink-muted hover:text-foreground"}`}
            >
              {o ? "Your Amazon" : "Rootmail’s"}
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
          ) : null}
        </div>
        <dl className="relative mt-8 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">Emails</dt>
            <dd className="tabular-nums">{emails === 0 ? "Free" : usd(emails)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">Customers</dt>
            <dd className="tabular-nums">{customers === 0 ? "Included" : usd(customers)}</dd>
          </div>
        </dl>
        <p className="relative pt-3 text-xs text-white/60">
          {own ? "You pay Amazon for delivery. " : ""}
          {b.paid
            ? `${MODEL.paid.clientsIncluded} customers and your whole team are included.`
            : `${MODEL.free.clients} customers and a team of ${MODEL.free.teamMembers} are included.`}
        </p>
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
