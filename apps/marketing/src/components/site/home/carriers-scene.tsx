"use client";

import { useState, type CSSProperties } from "react";
import { Ban, Check, Cloud, Mail, Megaphone, ReceiptText, Server } from "lucide-react";
import { ScrollFx } from "@rootmail/design";
import { cn } from "@/lib/utils";
import { Plane } from "./plane";

/**
 * Two emails, four ways out, one record.
 *
 * Scrolling flies them the first time. Then it is yours: pick an email, pick who
 * carries it, and watch its line in the record. The four are equals, and each
 * says in its own line what it does less of. Limits and refusals are what the
 * API does (our daily limit, 500 a day through a plain mail server, no bounces
 * back from one).
 */
const CARRIERS = ["rootmail", "ses", "mailgun", "smtp"] as const;
type Carrier = (typeof CARRIERS)[number];
const NAME: Record<Carrier, string> = { rootmail: "Rootmail", ses: "Amazon SES", mailgun: "Mailgun", smtp: "Your mail server" };
const THROUGH: Record<Carrier, string> = { rootmail: "Rootmail", ses: "Amazon SES", mailgun: "Mailgun", smtp: "your mail server" };

const MAIL = [
  { id: "booking", Icon: ReceiptText, subject: "Your booking is confirmed", to: "to Ana" },
  { id: "news", Icon: Megaphone, subject: "New classes this spring", to: "to 412 people" },
] as const;

/** When each plane flies, along the scene's scroll: first leg, second leg, its row. */
const T = [
  { a: 0.16, b: 0.26, row: 0.34 },
  { a: 0.22, b: 0.32, row: 0.4 },
];
const v = (o: Record<string, string | number>) => o as CSSProperties;

export function CarriersScene({ cap, freeMonthly }: { cap: number | null; freeMonthly: string }) {
  const [by, setBy] = useState<Carrier[]>(["rootmail", "mailgun"]);
  const [presses, setPresses] = useState([0, 0]);
  const [held, setHeld] = useState(1);
  const carry = (c: Carrier) => {
    setBy((r) => r.map((x, j) => (j === held ? c : x)));
    setPresses((p) => p.map((x, j) => (j === held ? x + 1 : x)));
  };
  // Once it has been pressed it is no longer the scroll's to reveal.
  const touched = presses.some((n) => n > 0);
  const over = (i: number) => i === 1 && by[1] === "rootmail" && cap !== null;

  const said = (i: number): [string, string] => {
    if (over(i)) return ["More than it takes today, so nothing was sent", "You find out before anyone gets half a campaign"];
    const through = `Through ${THROUGH[by[i]]}`;
    if (by[i] === "smtp") return [i === 0 ? "Handed over to send" : "412 handed over to send", `${through}. Bounces go to your own mailbox`];
    return [i === 0 ? "Accepted by Ana's mail provider" : "409 accepted, 3 addresses don't exist", through];
  };

  const about: Record<Carrier, React.ReactNode> = {
    rootmail: cap !== null ? (
      <>Nothing to connect. For now <strong className="font-semibold" data-fact>{cap}</strong> a day, to people who&apos;ve confirmed.</>
    ) : (
      <>Nothing to connect. {freeMonthly} emails a month are free.</>
    ),
    ses: "Your account, your reputation. Deliveries, bounces, opens and clicks come back.",
    mailgun: "Your account, your reputation. Deliveries and bounces come back, and opens if you track them.",
    smtp: "Any server that speaks SMTP. 500 a day, no bounce reports.",
  };

  return (
    <ScrollFx mode="pass" className="two-ways mx-auto mt-10 grid w-full max-w-md md:max-w-2xl lg:mt-14 lg:h-[30rem] lg:max-w-none lg:grid-cols-[13.5rem_minmax(0,1fr)_21rem_minmax(0,1fr)_19.5rem]">
      <div role="group" aria-label="Which email" className="relative z-10 grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-6">
        {MAIL.map(({ id, Icon, subject, to }, i) => (
          <button
            key={id}
            type="button"
            aria-pressed={held === i}
            onClick={() => setHeld(i)}
            className={cn(
              "press flex flex-col justify-between rounded-[1.5rem] bg-card p-4 text-left shadow-e2 transition-shadow lg:min-h-[8.75rem] lg:self-center",
              held === i ? "ring-2 ring-foreground" : "ring-1 ring-ink/5 hover:shadow-e3",
            )}
          >
            <span className={cn("grid size-9 place-items-center rounded-xl transition-colors", held === i ? "bg-foreground text-background" : "bg-well")}><Icon className="size-[1.15rem]" aria-hidden="true" /></span>
            <span className="mt-3 block">
              <span className="block text-[15px] font-semibold leading-snug">{subject}</span>
              <span className="mt-0.5 block text-xs text-ink-muted">{to}</span>
            </span>
          </button>
        ))}
      </div>

      <Roads leg="a" by={by} presses={presses} />

      <div role="group" aria-label={`Who carries “${MAIL[held].subject}”`} className="relative z-10 grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-4">
        {CARRIERS.map((c) => {
          const on = by[held] === c;
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              onClick={() => carry(c)}
              className={cn(
                "press flex items-center gap-2 rounded-[1.25rem] p-2.5 max-[380px]:gap-1.5 max-[380px]:p-2 text-left shadow-e2 transition-colors duration-interaction sm:flex-col sm:items-start sm:rounded-[1.5rem] sm:p-4 lg:flex-row lg:items-center lg:gap-3.5 lg:px-5 lg:py-3",
                on ? "bg-brass text-brass-ink" : "bg-card ring-1 ring-ink/5 hover:shadow-e3",
              )}
            >
              <span className={cn("grid size-8 shrink-0 place-items-center rounded-xl max-[380px]:size-7 sm:size-9", on ? "bg-brass-ink/10" : "bg-well")}>
                {c === "rootmail" ? (
                  <svg viewBox="0 0 20 20" className="size-[1.15rem]" aria-hidden="true"><path d="M3 5 L10 11 L17 5 M3 5 V15 H17 V5" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinejoin="round" /></svg>
                ) : c === "ses" ? <Cloud className="size-[1.15rem]" aria-hidden="true" /> : c === "mailgun" ? <Mail className="size-[1.15rem]" aria-hidden="true" /> : <Server className="size-[1.15rem]" aria-hidden="true" />}
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-snug sm:text-[15px]">{c === "smtp" ? <>Your <span className="hidden sm:inline">mail </span>server</> : NAME[c]}</span>
                <span className={cn("mt-0.5 hidden text-[13px] leading-snug sm:block", on ? "text-brass-ink/80" : "text-ink-muted")}>{about[c]}</span>
              </span>
            </button>
          );
        })}
        {/* On a phone only the one in use says its piece, so the record stays in view. */}
        <p className="col-span-2 min-h-[2.5em] text-balance px-2 text-center text-[13px] leading-snug text-ink-muted sm:hidden">{about[by[held]]}</p>
      </div>

      <Roads leg="b" by={by} presses={presses} over={over} />

      <div className="relative z-10 self-center rounded-[1.75rem] bg-card p-4 shadow-e3 ring-1 ring-ink/5 sm:p-5" aria-live="polite">
        <p className="px-1 text-sm font-semibold">Your record</p>
        <ul className="mt-3 space-y-2">
          {MAIL.map(({ id, subject }, i) => {
            const [what, how] = said(i);
            return (
              <li key={`${id}-${presses[i]}`} className={cn("rounded-2xl px-3.5 py-3", over(i) ? "bg-stopped-tint" : "bg-well", presses[i] > 0 && "replay-row")}>
                <p className="pl-[1.65rem] text-xs text-ink-muted">{subject}</p>
                <div className={touched ? undefined : "sfx-step"} style={v({ "--t": `calc(${T[i].row} + var(--wait))`, "--rise": "0rem" })}>
                  <p className="mt-0.5 flex items-start gap-2 text-sm font-medium leading-snug">
                    <span className={cn("mt-px grid size-[1.15rem] shrink-0 place-items-center rounded-full", over(i) ? "bg-stopped text-card" : "bg-foreground text-background")}>
                      {over(i) ? <Ban className="size-3" aria-hidden="true" /> : <Check className="size-3" aria-hidden="true" />}
                    </span>
                    {what}
                  </p>
                  <p className="mt-1 pl-[1.65rem] text-xs text-ink-muted">{how}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </ScrollFx>
  );
}

/**
 * The roads between two columns, sideways on a wide screen and downwards on a
 * phone, where the four carriers are two by two and the roads reach their
 * columns. Every way out is drawn faintly, and the one taken is solid.
 */
function Roads({ leg, by, presses, over }: { leg: "a" | "b"; by: Carrier[]; presses: number[]; over?: (i: number) => boolean }) {
  const mail = [0.25, 0.75];
  const end = [0.44, 0.56];
  const row = (c: Carrier) => (CARRIERS.indexOf(c) + 0.5) / 4;
  const col = (c: Carrier) => (CARRIERS.indexOf(c) % 2 ? 0.75 : 0.25);
  const across = (i: number, c: Carrier) => {
    const [y1, y2] = (leg === "a" ? [mail[i], row(c)] : [row(c), end[i]]).map((y) => y * 480);
    return `M 0 ${y1} C 70 ${y1}, 90 ${y2}, 160 ${y2}`;
  };
  const down = (i: number, c: Carrier) => {
    const [x1, x2] = (leg === "a" ? [mail[i], col(c)] : [col(c), end[i]]).map((x) => x * 400);
    return `M ${x1} 0 C ${x1} 30, ${x2} 34, ${x2} 64`;
  };
  return (
    <div aria-hidden="true" className="pointer-events-none -my-px lg:my-0">
      {([["across", "0 0 160 480", "hidden h-full w-full lg:block", "xMidYMid slice", across, 40], ["down", "0 0 400 64", "h-auto w-full lg:hidden", "xMidYMid meet", down, 30]] as const).map(([k, box, cls, fit, path, size]) => (
        <svg key={k} viewBox={box} preserveAspectRatio={fit} className={`${cls} overflow-visible`}>
          {CARRIERS.flatMap((c) => (leg === "a" ? [0, 1] : [0]).map((i) => (
            <path key={`${i}${c}`} d={path(i, c)} className="stroke-ink/12" strokeWidth="1.5" strokeDasharray="1 7" strokeLinecap="round" fill="none" />
          )))}
          {[0, 1].map((i) => (
            <path key={i} d={path(i, by[i])} className={over?.(i) ? "stroke-stopped/50" : "stroke-ink/40"} strokeWidth="2" strokeDasharray="6 7" strokeLinecap="round" fill="none" />
          ))}
          {[0, 1].map((i) =>
            over?.(i) ? null : (
              <g
                key={`${i}-${presses[i]}`}
                className={cn("road-plane", presses[i] > 0 && `replay-${leg}`)}
                style={v({ "--path": `path("${path(i, by[i])}")`, "--t": `calc(${T[i][leg]} + var(--wait))` })}
              >
                <Plane size={size} tone={i === 0 ? "paper" : "brass"} />
              </g>
            ),
          )}
        </svg>
      ))}
    </div>
  );
}
