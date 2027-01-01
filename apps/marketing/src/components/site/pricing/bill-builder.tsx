"use client";

import type { CSSProperties } from "react";
import { useMemo, useState } from "react";
import { Mail, Users, Network } from "lucide-react";
import { MODEL, STOPS, bill, fmt, usd } from "@/lib/plan-model";
import { CtaButton } from "../cta-button";

/**
 * The page's main act: three meters you size with your thumb, and a bill that
 * writes itself beside them, line by line. A meter at its free amount prints
 * "free"; the moment it moves past, its line takes a price. The switch for the
 * reader's own Amazon or Mailgun account halves emails and reprices people,
 * in place. Today's beta limit sits under the total, because nobody can pay
 * yet and the page must not suggest otherwise.
 */
type Meter = { key: "blocks" | "people" | "clients"; label: string; icon: typeof Mail; tile: string; show: (v: number) => string; sub: (v: number) => string };

const METERS: Meter[] = [
  {
    key: "blocks",
    label: "Emails your product sends",
    icon: Mail,
    tile: "44 96% 70%",
    show: (v) => (v ? fmt(v * MODEL.emails.blockSize) : fmt(MODEL.free.emailsPerMonth)),
    sub: (v) => (v ? `a month · ${v} block${v > 1 ? "s" : ""} of ${fmt(MODEL.emails.blockSize)}` : "a month, free"),
  },
  {
    key: "people",
    label: "People you market to",
    icon: Users,
    tile: "262 88% 87%",
    show: (v) => fmt(v),
    sub: (v) => (v <= MODEL.free.people ? "free · each person counts once" : `each counted once · ${MODEL.paid.marketingEmailsPerPerson} emails each a month`),
  },
  {
    key: "clients",
    label: "Clients you send for",
    icon: Network,
    tile: "192 70% 82%",
    show: (v) => fmt(v),
    sub: (v) => (v <= MODEL.free.clients ? `${MODEL.free.clients} free, ${MODEL.paid.clientsIncluded} on Paid` : v <= MODEL.paid.clientsIncluded ? "included on Paid" : `${MODEL.paid.clientsIncluded} included, then $1 each, up to $${MODEL.clients.cap}`),
  },
];

export function BillBuilder() {
  const [idx, setIdx] = useState({ blocks: 3, people: 0, clients: 2 });
  const [own, setOwn] = useState(false);
  const [yearly, setYearly] = useState(false);
  const values = { blocks: STOPS.blocks[idx.blocks], people: STOPS.people[idx.people], clients: STOPS.clients[idx.clients] };
  const b = useMemo(() => bill({ ...values, own }), [values.blocks, values.people, values.clients, own]);
  const total = yearly ? b.monthly * MODEL.yearlyMonths : b.monthly;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.1fr_1fr] lg:gap-8">
      <div className="grid gap-3">
        {METERS.map((m) => {
          const i = idx[m.key];
          const stops = STOPS[m.key];
          const v = stops[i];
          return (
            <div key={m.key} className="tile-tone rounded-[1.75rem] p-5 sm:p-6" style={{ "--tile": m.tile } as CSSProperties}>
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-xl bg-white/70">
                  <m.icon className="size-4" aria-hidden="true" />
                </span>
                <label htmlFor={`meter-${m.key}`} className="text-[15px] font-semibold">
                  {m.label}
                </label>
              </div>
              <p className="mt-4 flex items-baseline gap-2">
                <span className="display-num text-[2.6rem] leading-none tracking-[-0.03em]">{m.show(v)}</span>
              </p>
              <p className="mt-1 text-[13.5px] text-ink-muted">{m.sub(v)}</p>
              <input
                id={`meter-${m.key}`}
                type="range"
                min={0}
                max={stops.length - 1}
                step={1}
                value={i}
                onChange={(e) => setIdx((s) => ({ ...s, [m.key]: Number(e.target.value) }))}
                aria-valuetext={`${m.show(v)} ${m.sub(v)}`}
                className="price-range mt-3 w-full"
                style={{ "--pct": `${(i / (stops.length - 1)) * 100}%` } as CSSProperties}
              />
            </div>
          );
        })}
      </div>

      <div className="lg:sticky lg:top-28 lg:self-start">
        <div className="bill-paper">
          <div className="flex items-center justify-between gap-3">
            <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-ink-muted">Your bill</p>
            <div className="bill-seg" role="group" aria-label="Billing period">
              <button type="button" aria-pressed={!yearly} onClick={() => setYearly(false)}>Monthly</button>
              <button type="button" aria-pressed={yearly} onClick={() => setYearly(true)}>Yearly</button>
            </div>
          </div>

          <ul className="mt-5 space-y-1.5">
            {b.lines.map((l) => (
              <li key={l.key} className="bill-line" data-free={l.amount === 0 ? "" : undefined}>
                <span>
                  <span className="block text-[15px] font-semibold">{l.label}</span>
                  <span className="block text-[13px] text-ink-muted">{l.detail}</span>
                </span>
                <span className="bill-amount">{l.amount === 0 ? "Free" : usd(yearly ? l.amount * MODEL.yearlyMonths : l.amount)}</span>
              </li>
            ))}
          </ul>

          <label className="bill-switch mt-4">
            <input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />
            <span className="bill-switch-track" aria-hidden="true"><i /></span>
            <span className="text-[14px] leading-snug">
              I send through my own Amazon or Mailgun account
              <span className="block text-[12.5px] text-ink-muted">Emails at half price, people from $3 per 1,000. You pay them for delivery.</span>
            </span>
          </label>

          <div className="bill-total mt-5">
            <p className="text-[13px] text-ink-muted">{b.paid ? "Paid" : "Free"} · {yearly ? "a year, for 10 months' price" : "a month"}</p>
            <p className="display-num mt-1 text-[3.25rem] leading-none tracking-[-0.04em]">{usd(total)}</p>
            {b.needsBlockForClients ? (
              <p className="mt-2 text-[13px] text-ink-muted">More than {MODEL.free.clients} clients needs Paid, which starts with one block.</p>
            ) : null}
            {b.paid ? (
              <p className="mt-2 text-[13px] text-ink-muted">
                Past your blocks, {usd(MODEL.emails.overagePer1000)} per 1,000 up to a spending limit you set.
              </p>
            ) : null}
          </div>

          <div className="bill-beta mt-4">
            <span className="bill-beta-dot" aria-hidden="true" />
            <p className="text-[13px] leading-snug">
              <strong className="font-semibold">Open beta: nobody pays today.</strong> These are the prices when paid plans open. Until then a new
              account sends up to {MODEL.beta.newAccountPerDay} emails a day of each kind, and a beta tester up to {MODEL.beta.testerPerDay}.
            </p>
          </div>

          <CtaButton label="Start free" size="lg" arrow className="mt-5 w-full" />
        </div>
      </div>
    </div>
  );
}
