"use client";

import { useState } from "react";
import { Megaphone, Receipt } from "lucide-react";
import type { PublicPricing } from "@/lib/pricing";

/**
 * Two sliders and a total: how many emails your app sends, how many people
 * you write to. It runs the same sums as the calculators on /pricing (blocks
 * for sends, the cheapest paid plan per 1,000 contacts), with prices from the
 * live catalog passed in by the server, so the figure can't drift from
 * checkout. Deliberately small: one state hook per slider, no animation loop.
 */
const SEND_STEPS = [1_000, 3_000, 10_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000];

const n = (v: number) => v.toLocaleString("en-US");
const money = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

export function PriceDial({
  tx,
  mk,
}: {
  tx: PublicPricing["wings"]["transactional"];
  mk: PublicPricing["wings"]["marketing"];
}) {
  const contactSteps = Array.from(new Set([0, 250, ...mk.contact_steps])).sort((a, b) => a - b);
  const [si, setSi] = useState(SEND_STEPS.indexOf(10_000));
  const [ci, setCi] = useState(Math.max(0, contactSteps.indexOf(mk.free_contacts)));
  const sends = SEND_STEPS[si];
  const contacts = contactSteps[ci];

  let sendCost = 0;
  if (sends > tx.free_sends) {
    const blocks = Math.min(Math.ceil(sends / tx.block_size), tx.max_blocks);
    const rate =
      tx.brackets.find((b) => blocks <= b.up_to_blocks)?.per_block ?? tx.brackets[tx.brackets.length - 1]?.per_block ?? 0;
    sendCost = blocks * rate;
  }
  const plan = [...mk.tiers].filter((t) => (t.per_thousand_cents ?? 0) > 0).sort((a, b) => a.rank - b.rank)[0];
  const contactCost =
    contacts > mk.free_contacts && plan?.per_thousand_cents
      ? Math.round((contacts * plan.per_thousand_cents) / 1000) / 100
      : 0;
  const total = sendCost + contactCost;

  return (
    <div className="mx-auto mt-12 grid max-w-4xl grid-cols-1 gap-4 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] [&>*]:min-w-0">
      <div className="rounded-3xl bg-card p-6 shadow-e2 md:p-8">
        <Slider
          icon={<Receipt className="h-5 w-5" aria-hidden />}
          label="Emails your app sends a month"
          hint="Receipts, resets, alerts"
          value={n(sends)}
          index={si}
          max={SEND_STEPS.length - 1}
          onChange={setSi}
          free={sends <= tx.free_sends}
        />
        <div className="my-7 h-px bg-rule" />
        <Slider
          icon={<Megaphone className="h-5 w-5" aria-hidden />}
          label="People on your mailing list"
          hint="Newsletters and campaigns"
          value={contacts === 0 ? "None" : n(contacts)}
          index={ci}
          max={contactSteps.length - 1}
          onChange={setCi}
          free={contacts <= mk.free_contacts}
        />
      </div>

      <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl bg-plum p-6 text-[hsl(40_33%_96%)] shadow-e2 md:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brass/25 blur-3xl" />
        <div className="relative">
          <p className="text-sm text-white/70">You&apos;d pay</p>
          <p className="mt-2 flex items-baseline gap-2" aria-live="polite">
            <span className="display-num text-6xl leading-none tracking-tight tabular-nums" data-fact>
              {total === 0 ? "$0" : money(total)}
            </span>
            <span className="text-white/70">a month</span>
          </p>
          {total === 0 ? (
            <p className="mt-3 inline-flex rounded-full bg-brass px-3 py-1 text-sm font-semibold text-brass-ink">
              Inside the free plan
            </p>
          ) : null}
        </div>
        <dl className="relative mt-8 space-y-2 border-t border-white/15 pt-4 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">Sending</dt>
            <dd className="tabular-nums">{sendCost === 0 ? "Free" : money(sendCost)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-white/70">Mailing list{contactCost > 0 && plan ? `, ${plan.name}` : ""}</dt>
            <dd className="tabular-nums">{contactCost === 0 ? "Free" : money(contactCost)}</dd>
          </div>
        </dl>
        <p className="relative pt-3 text-xs text-white/60">Everything else is included. Each meter bills on its own.</p>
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
