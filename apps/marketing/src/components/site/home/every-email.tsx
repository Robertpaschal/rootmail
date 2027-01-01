"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ScrollFx } from "@rootmail/design";
import { AtSign, CornerDownLeft, KeyRound, Megaphone, ReceiptText, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * One sentence that IS the feature list. Each noun is a chip you can press,
 * and pressing it shows that email, as your customer's customer would get it. Text that
 * does something, rather than a wall of it.
 */
const CHIPS = {
  receipt: {
    Icon: ReceiptText,
    label: "receipts",
    from: "orders@ridgeline.shop",
    subject: "Order #4821 is on its way",
    body: "Your parcel left our warehouse this morning. Track it any time from your account.",
    note: "Sent by your product through one API call, the moment the order ships.",
  },
  newsletter: {
    Icon: Megaphone,
    label: "newsletters",
    from: "news@northlakegym.com",
    subject: "New classes this spring",
    body: "Three new evening classes start Monday. Here's the timetable and how to book.",
    note: "Designed by dragging blocks, no code, and sent to the gym's own list.",
  },
  reset: {
    Icon: KeyRound,
    label: "password resets",
    from: "security@harbourclinic.com",
    subject: "Reset your password",
    body: "Use the button below to choose a new password. It works for 30 minutes.",
    note: "Still delivered to people who left the clinic's newsletter. It's a different kind of mail.",
  },
  invite: {
    Icon: UserPlus,
    label: "invitations",
    from: "team@lakeshore.co",
    subject: "Dana invited you to Lakeshore",
    body: "Join the workspace to see the schedule and reply to customers together.",
    note: "Sent from your customer's own address, so nobody wonders who it's from.",
  },
  replies: {
    Icon: CornerDownLeft,
    label: "the replies",
    from: "ana@sunsetvillas.com",
    subject: "Re: Your booking is confirmed",
    body: "Lovely, thank you! Could we get a late checkout on the 17th?",
    note: "Lands in one inbox, filed under the customer it was for.",
  },
} as const;
type Key = keyof typeof CHIPS;

function Chip({ k, active, onPick }: { k: Key; active: boolean; onPick: (k: Key) => void }) {
  const { Icon, label } = CHIPS[k];
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => onPick(k)}
      className={cn(
        "press ml-1 inline-flex translate-y-[-0.06em] items-center gap-[0.3em] rounded-[0.5em] border px-[0.35em] py-[0.05em] align-middle text-[0.86em] font-semibold leading-tight transition-colors duration-interaction",
        active ? "border-transparent bg-foreground text-background shadow-e2" : "border-ink/15 bg-card shadow-e1 hover:border-ink/30",
      )}
    >
      <Icon className="size-[0.85em]" strokeWidth={2} aria-hidden="true" />
      {label}
    </button>
  );
}

type Piece = string | { chip: Key; after?: string } | { brand: true; after?: string };
const SENTENCE: Piece[] = [
  "Send",
  "each",
  "customer's",
  { chip: "receipt", after: "," },
  { chip: "newsletter", after: "," },
  { chip: "reset" },
  "and",
  { chip: "invite" },
  "from",
  { brand: true, after: "," },
  "then",
  "read",
  { chip: "replies" },
  "in",
  "one",
  "place.",
];
const TAIL = "One account for you, a separate record for each of them.".split(" ");
const ORDER: Key[] = ["receipt", "newsletter", "reset", "invite", "replies"];

export function EveryEmail() {
  const [k, setK] = useState<Key>("receipt");
  const touched = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const pick = (next: Key) => {
    touched.current = true;
    setK(next);
  };
  // The emails play through by themselves while the section is on screen,
  // until the reader presses one.
  useEffect(() => {
    const el = root.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let timer = 0;
    const io = new IntersectionObserver(([e]) => {
      window.clearInterval(timer);
      if (e.isIntersecting)
        timer = window.setInterval(() => {
          if (!touched.current) setK((cur) => ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length]);
        }, 2800);
    });
    io.observe(el);
    return () => {
      io.disconnect();
      window.clearInterval(timer);
    };
  }, []);
  const c = CHIPS[k];
  const total = SENTENCE.length + TAIL.length;
  // Each word lights up in turn as you scroll the sentence up the screen;
  // the chips pop in when their turn comes.
  const at = (i: number) => ({ "--t": (0.12 + (i / total) * 0.36).toFixed(3) }) as CSSProperties;
  const parts: ReactNode[] = SENTENCE.map((piece, i) => {
    if (typeof piece === "string")
      return (
        <span key={i} className="sfx-word" style={at(i)}>
          {piece}{" "}
        </span>
      );
    const inner =
      "chip" in piece ? (
        <Chip k={piece.chip} active={k === piece.chip} onPick={pick} />
      ) : (
        <span className="ml-1 inline-flex translate-y-[-0.06em] items-center gap-[0.3em] rounded-[0.5em] bg-brass px-[0.35em] py-[0.05em] align-middle text-[0.86em] font-semibold leading-tight text-brass-ink">
          <AtSign className="size-[0.85em]" aria-hidden="true" /> their own domain
        </span>
      );
    return (
      <span key={i}>
        <span className="sfx-pop inline-block whitespace-nowrap" style={at(i)}>
          {inner}
          {piece.after}
        </span>{" "}
      </span>
    );
  });
  return (
    <section className="cv-auto relative isolate overflow-hidden py-16 md:py-28">
      <div aria-hidden="true" className="pointer-events-none absolute right-[-10rem] top-10 -z-10 size-[30rem] rounded-full bg-[radial-gradient(closest-side,hsl(150_40%_60%/0.14),transparent)]" />
      <div ref={root} className="container grid items-center gap-10 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-16">
        <ScrollFx as="p" mode="pass" className="text-[clamp(1.75rem,3.6vw,3.25rem)] font-semibold leading-[1.3] tracking-[-0.03em]">
          {parts}
          {TAIL.map((w, j) => (
            <span key={`t${j}`} className="sfx-word text-ink-muted" style={at(SENTENCE.length + j)}>
              {w}{" "}
            </span>
          ))}
        </ScrollFx>

        <figure aria-live="polite" className="relative">
          <div aria-hidden="true" className="absolute -inset-3 -z-10 rotate-2 rounded-[2rem] bg-brass/25" />
          <div key={k} className="animate-fade-rise rounded-[1.75rem] bg-card p-5 shadow-e3 sm:p-6">
            <div className="flex items-center gap-3 border-b border-ink/10 pb-4">
              <span className="grid size-10 place-items-center rounded-xl bg-well">
                <c.Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{c.subject}</p>
                <p className="truncate font-mono text-xs text-ink-muted">{c.from}</p>
              </div>
            </div>
            <p className="pt-4 text-[15px] leading-relaxed">{c.body}</p>
            <figcaption className="mt-5 rounded-2xl bg-well px-4 py-3 text-sm leading-relaxed text-ink-muted">{c.note}</figcaption>
          </div>
        </figure>
      </div>
    </section>
  );
}
