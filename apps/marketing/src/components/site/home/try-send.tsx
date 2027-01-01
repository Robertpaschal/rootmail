"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Check, CornerDownLeft, Inbox, Mail, RotateCcw, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { Tilt } from "@rootmail/design";
import { MailPicture } from "./mail-picture";
import { Plane } from "./plane";

/**
 * THE HERO: try it, don't read about it (owner, 22 December 2026).
 *
 * A visitor picks an email, changes who it goes to, presses Send, and watches
 * what happens to it, told in plain sentences and shown arriving on a phone.
 * That is the product in one gesture: you send, and you get told the truth
 * about what happened next.
 *
 * The honesty rules survive in human form. Every step carries a tag:
 *   confirmed  — the mail provider told us (a solid chip)
 *   a guess    — an open from a tracking image (a DASHED chip, never solid)
 *   rootmail   — something we did on your behalf
 * It is an example with invented people, and says so.
 *
 * Motion only reveals steps the visitor asked for by pressing Send. Before
 * that the panel says plainly what will happen; with reduced motion every step
 * appears at once.
 */

type Tag = "confirmed" | "guess" | "rootmail";
type Step = { at: string; text: (name: string) => string; tag: Tag; detail?: (name: string) => string };
type Kind = "booking" | "newsletter" | "reset";

const KINDS: Record<
  Kind,
  { label: string; from: string; sender: string; subject: string; body: (n: string) => string; steps: Step[]; reply?: string }
> = {
  booking: {
    label: "Booking confirmation",
    from: "bookings@sunsetvillas.com",
    sender: "Sunset Villas",
    subject: "Your booking is confirmed",
    body: (n) => `Hi ${n}, you're all set for 14–17 March. Check-in is from 3pm.`,
    steps: [
      { at: "09:14:02", tag: "confirmed", text: () => "Sent from bookings@sunsetvillas.com" },
      { at: "09:14:06", tag: "confirmed", text: (n) => `Accepted by ${n}'s mail provider`, detail: () => "Four seconds, start to finish." },
      { at: "09:41:55", tag: "guess", text: (n) => `${n} probably opened it`, detail: () => "Opens come from a tracking image, and some apps load it for you. So we call it a guess." },
      { at: "11:47:10", tag: "confirmed", text: (n) => `${n} replied`, detail: () => "It landed in your shared inbox, with your email underneath." },
      { at: "11:47:10", tag: "rootmail", text: () => "Tomorrow's reminder was cancelled", detail: (n) => `Because ${n} already wrote back. Nobody had to remember.` },
    ],
    reply: "Lovely, thank you! Could we get a late checkout on the 17th?",
  },
  newsletter: {
    label: "Newsletter",
    from: "news@northlakegym.com",
    sender: "Northlake Gym",
    subject: "New classes this spring",
    body: (n) => `Hi ${n}, three new evening classes start on Monday. Here's the timetable.`,
    steps: [
      { at: "06:00:00", tag: "confirmed", text: () => "Sending to 4,812 subscribers" },
      { at: "06:03:41", tag: "confirmed", text: () => "4,786 accepted by their mail providers" },
      { at: "06:03:41", tag: "rootmail", text: () => "22 addresses no longer exist", detail: () => "We've stopped mailing them, so they never count against you twice." },
      { at: "08:15:12", tag: "rootmail", text: () => "3 people unsubscribed", detail: () => "The newsletter stops. Their receipts and password resets still arrive." },
      { at: "09:00:00", tag: "guess", text: () => "About 1,900 probably opened it", detail: () => "A guess, from tracking images. We never show it as fact." },
    ],
  },
  reset: {
    label: "Password reset",
    from: "security@harbourclinic.com",
    sender: "Harbour Clinic",
    subject: "Reset your password",
    body: (n) => `Hi ${n}, use the button below to choose a new password. It works for 30 minutes.`,
    steps: [
      { at: "22:41:08", tag: "confirmed", text: (n) => `Sent the moment ${n} asked` },
      { at: "22:41:10", tag: "confirmed", text: (n) => `Accepted by ${n}'s mail provider`, detail: () => "2.1 seconds after the request." },
      { at: "22:41:10", tag: "rootmail", text: () => "Sent even though they unsubscribed", detail: (n) => `${n} left your newsletter last month. A reset is a different kind of mail, so it still goes.` },
      { at: "so far", tag: "guess", text: () => "Not opened yet, as far as we can tell", detail: () => "If we can't see it, we don't pretend we did." },
    ],
  },
};

const TAG_LABEL: Record<Tag, string> = { confirmed: "Confirmed", guess: "A guess", rootmail: "Rootmail did this" };

function TagChip({ tag }: { tag: Tag }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        tag === "confirmed" && "bg-witnessed-tint text-witnessed",
        tag === "guess" && "border border-dashed border-ink/35 text-ink-muted",
        tag === "rootmail" && "bg-brass-tint text-brass-text",
      )}
    >
      {tag === "confirmed" ? <Check className="size-3" aria-hidden="true" /> : null}
      {tag === "rootmail" ? <Sparkles className="size-3" aria-hidden="true" /> : null}
      {TAG_LABEL[tag]}
    </span>
  );
}

export function TrySend() {
  const [kind, setKind] = useState<Kind>("booking");
  const [name, setName] = useState("Ana");
  const [shown, setShown] = useState(0); // steps revealed
  const [sent, setSent] = useState(false);
  const timers = useRef<number[]>([]);
  const k = KINDS[kind];
  const who = name.trim() || "Ana";

  const stage = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const plane = useRef<HTMLDivElement>(null);
  /** The press throws it: from the button, up and over, onto the phone. */
  const fly = () => {
    const [s, b, t, el] = [stage.current, button.current, phone.current, plane.current];
    if (!s || !b || !t || !el) return;
    const [o, f, to] = [s, b, t].map((x) => x.getBoundingClientRect());
    const a = { x: f.right - o.left - 24, y: f.top - o.top + f.height / 2 };
    const z = { x: to.left - o.left + to.width / 2, y: to.top - o.top + to.height * 0.45 };
    const side = z.x - a.x > 120;
    // One bend: over the top beside each other, out to the right when stacked.
    const c = side ? { x: a.x + (z.x - a.x) * 0.45, y: Math.min(a.y, z.y) - 170 } : { x: o.width - 10, y: (a.y + z.y) / 2 - 40 };
    const frames: Keyframe[] = [];
    for (let i = 0; i <= 24; i++) {
      const p = i / 24;
      const u = 1 - p;
      const x = u * u * a.x + 2 * u * p * c.x + p * p * z.x;
      const y = u * u * a.y + 2 * u * p * c.y + p * p * z.y;
      const deg = (Math.atan2(u * (c.y - a.y) + p * (z.y - c.y), u * (c.x - a.x) + p * (z.x - c.x)) * 180) / Math.PI;
      frames.push({ transform: `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${deg.toFixed(1)}deg) scale(${(1 - p * p * 0.35).toFixed(3)})`, opacity: p > 0.92 ? 0 : Math.min(1, p * 8) });
    }
    el.animate(frames, { duration: 1150, easing: "cubic-bezier(.45,.05,.35,1)" });
  };

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  useEffect(() => clear, []);

  const send = () => {
    clear();
    setSent(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setShown(k.steps.length);
      return;
    }
    fly();
    setShown(0);
    k.steps.forEach((_, i) => {
      timers.current.push(window.setTimeout(() => setShown(i + 1), 250 + i * 900));
    });
  };
  const reset = (next?: Kind) => {
    clear();
    setSent(false);
    setShown(0);
    if (next) setKind(next);
  };

  const arrived = sent && shown >= 2;
  const replied = kind === "booking" && shown >= 4;

  return (
    <div ref={stage} className="relative mx-auto max-w-6xl">
      <div ref={plane} aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-20 opacity-0">
        <svg viewBox="-30 -30 60 60" className="absolute size-[4.5rem] -translate-x-1/2 -translate-y-1/2 overflow-visible"><Plane /></svg>
      </div>
      {/* A warm light under the stage. Decoration. */}
      <div aria-hidden="true" className="pointer-events-none absolute -inset-x-10 -top-10 bottom-0 -z-10 rounded-[3rem] bg-[radial-gradient(50%_60%_at_50%_30%,hsl(var(--brass)/0.18),transparent_70%)]" />

      <div className="grid gap-4 rounded-[2rem] border border-ink/10 bg-card/80 p-3 shadow-e3 backdrop-blur-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:p-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* ── Compose ───────────────────────────────────────────── */}
        <section aria-label="Write an email" className="flex flex-col rounded-[1.5rem] bg-paper p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold">Send an email</p>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink-muted"><span className="size-1.5 rounded-full bg-brass motion-safe:animate-pulse" />Live preview</span>
          </div>

          <div role="tablist" aria-label="Kind of email" className="mt-4 flex flex-wrap gap-2">
            {(Object.keys(KINDS) as Kind[]).map((key) => (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={kind === key}
                onClick={() => reset(key)}
                className={cn(
                  "press min-h-10 rounded-full border px-3.5 text-sm font-medium transition-colors duration-interaction",
                  kind === key ? "border-transparent bg-foreground text-background" : "border-ink/15 bg-card hover:border-ink/30",
                )}
              >
                {KINDS[key].label}
              </button>
            ))}
          </div>

          {/* The letter takes the height the other side grows to, so the button stays at the bottom. */}
          <div className="mt-5 flex flex-1 flex-col overflow-hidden rounded-2xl border border-ink/10 bg-card">
            <div className="flex items-center gap-3 border-b border-ink/10 px-4 py-3 text-sm">
              <span className="w-14 shrink-0 text-ink-muted">From</span>
              <span className="truncate font-medium">{k.from}</span>
            </div>
            <label className="flex items-center gap-3 border-b border-ink/10 px-4 py-2 text-sm">
              <span className="w-14 shrink-0 text-ink-muted">To</span>
              <input
                value={name}
                onChange={(e) => {
                  setName(e.target.value.slice(0, 24));
                  if (sent) reset();
                }}
                aria-label="Recipient's first name"
                className="-ml-2 min-h-9 w-full rounded-lg bg-transparent px-2 font-medium outline-none ring-brass-text/40 transition-shadow focus:bg-well focus:ring-2"
              />
            </label>
            <div className="flex items-center gap-3 border-b border-ink/10 px-4 py-3 text-sm">
              <span className="w-14 shrink-0 text-ink-muted">Subject</span>
              <span className="truncate font-medium">{k.subject}</span>
            </div>
            <p className="px-4 pb-3 pt-4 text-sm leading-relaxed text-ink-muted">{k.body(who)}</p>
            <MailPicture kind={kind} className="mx-4 mb-4 hidden min-h-28 flex-1 lg:block" />
            <p className="px-4 pb-4 text-sm font-medium">{k.sender}</p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {sent ? (
              <button ref={button} type="button" onClick={() => send()} className="press inline-flex h-12 items-center gap-2 rounded-full border border-ink/15 bg-card px-5 text-sm font-semibold hover:border-ink/30">
                <RotateCcw className="size-4" aria-hidden="true" /> Send it again
              </button>
            ) : (
              <button
                ref={button}
                type="button"
                onClick={send}
                className="press group inline-flex h-12 items-center gap-2.5 rounded-full bg-foreground pl-5 pr-2 text-sm font-semibold text-background shadow-[0_8px_24px_-10px_hsl(var(--ink)/0.6)]"
              >
                Send to {who}
                <span className="inline-flex size-8 items-center justify-center rounded-full bg-brass text-brass-ink transition-transform duration-interaction group-hover:-translate-y-0.5">
                  <ArrowUp className="size-4" aria-hidden="true" />
                </span>
              </button>
            )}
          </div>
        </section>

        {/* ── What happened ─────────────────────────────────────── */}
        <section aria-label="What happened to it" className="relative flex flex-col gap-4 rounded-[1.5rem] bg-well p-5 sm:p-6">
          {/* The recipient's phone, small. */}
          <Tilt className="mx-auto w-full max-w-[19rem] rounded-[2.25rem]" max={10}>
          <div ref={phone} className="rounded-[2.25rem] bg-[hsl(30_8%_9%)] p-2 shadow-e3 ring-1 ring-white/10">
            <div className="relative overflow-hidden rounded-[1.75rem] bg-[linear-gradient(165deg,hsl(44_92%_84%),hsl(32_70%_74%)_55%,hsl(16_70%_76%))] px-3 pb-4 pt-3 text-[hsl(30_10%_12%)]">
              <div className="flex items-center justify-between px-2 text-[11px] font-semibold opacity-80">
                <span>{k.steps[0].at.slice(0, 5)}</span>
                <span className="h-4 w-16 rounded-full bg-[hsl(30_8%_9%)]" aria-hidden="true" />
                <span>{who}&apos;s phone</span>
              </div>
              <div className="mt-6 min-h-[8.5rem] lg:min-h-[16rem]">
                {arrived ? (
                  <div className="animate-fade-rise rounded-2xl bg-[hsl(40_33%_98%/0.92)] p-3 text-[hsl(30_10%_12%)] shadow-e2 backdrop-blur">
                    <div className="flex items-center gap-2 text-[11px] text-[hsl(30_5%_37%)]">
                      <span className="grid size-5 place-items-center rounded-md bg-brass text-brass-ink">
                        <Mail className="size-3" aria-hidden="true" />
                      </span>
                      <span className="font-semibold text-[hsl(30_10%_12%)]">{k.sender}</span>
                      <span className="ml-auto">now</span>
                    </div>
                    <p className="mt-1.5 text-sm font-semibold">{k.subject}</p>
                    <p className="line-clamp-2 text-xs text-[hsl(30_5%_37%)]">{k.body(who)}</p>
                  </div>
                ) : (
                  <div className="pt-2 text-center lg:pt-14">
                    <p className="text-5xl font-semibold leading-none tracking-tight tabular-nums">{k.steps[0].at.slice(0, 5)}</p>
                    <p className="mt-2 text-xs font-medium opacity-70">{sent ? "Something's on its way…" : "Tuesday · no new mail"}</p>
                  </div>
                )}
                {replied ? (
                  <div className="ml-6 mt-3 animate-fade-rise rounded-2xl rounded-br-md bg-[hsl(30_8%_9%)] px-3 py-2 text-xs leading-relaxed text-[hsl(40_33%_96%)] shadow-e1">
                    <span className="mb-0.5 flex items-center gap-1 font-semibold">
                      <CornerDownLeft className="size-3" aria-hidden="true" /> {who} replied
                    </span>
                    {k.reply}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          </Tilt>

          {/* What we can tell you, in order. */}
          <div aria-live="polite" className="flex-1">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <Inbox className="size-4" aria-hidden="true" /> What rootmail tells you
            </p>
            {!sent ? (
              <p className="mt-3 text-sm leading-relaxed text-ink-muted">
                Press send. You&apos;ll see each thing that happens to this email, and whether we know it for sure
                or are only guessing.
              </p>
            ) : (
              <ol className="mt-3 space-y-2.5">
                {k.steps.slice(0, shown).map((s, i) => (
                  <li key={`${kind}-${i}`} className="animate-fade-rise rounded-2xl bg-card px-3.5 py-3 shadow-e1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-mono text-[11px] text-ink-muted">{s.at}</span>
                      <span className="order-last basis-full text-sm font-medium lg:order-none lg:basis-auto">{s.text(who)}</span>
                      <span className="ml-auto"><TagChip tag={s.tag} /></span>
                    </div>
                    {s.detail ? <p className="mt-1 text-xs leading-relaxed text-ink-muted">{s.detail(who)}</p> : null}
                  </li>
                ))}
                {shown < k.steps.length ? (
                  <li className="flex items-center gap-2 px-1 text-xs text-ink-muted" aria-hidden="true">
                    <span className="size-1.5 animate-throb rounded-full bg-ink-muted" /> waiting for the next thing to happen
                  </li>
                ) : null}
              </ol>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
