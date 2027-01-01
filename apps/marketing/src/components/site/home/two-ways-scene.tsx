"use client";

import { useState, type CSSProperties } from "react";
import { ArrowLeftRight, Ban, Check, Cloud, Megaphone, ReceiptText } from "lucide-react";
import { ScrollFx } from "@rootmail/design";
import { cn } from "@/lib/utils";
import { Plane } from "./plane";

/**
 * Two emails leave, each by its own road, and land in one record.
 *
 * Scrolling flies them the first time. Then it is yours: press an email and it
 * takes the other road. The newsletter shows the honest part, because 4,812
 * emails don't fit through Rootmail's setup today and the product says so before
 * it sends any. Rows, limits and refusals are what the API does.
 */
type Road = "ours" | "own";
const MAIL = [
  { id: "booking", Icon: ReceiptText, subject: "Your booking is confirmed", to: "to Ana" },
  { id: "news", Icon: Megaphone, subject: "New classes this spring", to: "to 4,812 people" },
] as const;

/** When each plane flies, along the scene's scroll: first leg, second leg, its row. */
const T = [
  { a: 0.16, b: 0.26, row: 0.34 },
  { a: 0.22, b: 0.32, row: 0.4 },
];
const v = (o: Record<string, string | number>) => o as CSSProperties;

export function TwoWaysScene({ cap, freeMonthly }: { cap: number | null; freeMonthly: string }) {
  const [road, setRoad] = useState<Road[]>(["ours", "own"]);
  const [presses, setPresses] = useState([0, 0]);
  const swap = (i: number) => {
    setRoad((r) => r.map((x, j) => (j === i ? (x === "ours" ? "own" : "ours") : x)));
    setPresses((p) => p.map((x, j) => (j === i ? x + 1 : x)));
  };
  const over = (i: number) => i === 1 && road[1] === "ours" && cap !== null;

  return (
    <ScrollFx mode="pass" className="two-ways mx-auto mt-10 grid w-full max-w-md md:max-w-2xl lg:mt-14 lg:h-[25rem] lg:max-w-none lg:grid-cols-[14rem_minmax(0,1fr)_18.5rem_minmax(0,1fr)_20rem]">
      <div className="relative z-10 grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-6">
        {MAIL.map(({ id, Icon, subject, to }, i) => (
          <button
            key={id}
            type="button"
            onClick={() => swap(i)}
            aria-label={`${subject}, ${to}. Goes through ${road[i] === "ours" ? "Rootmail's setup" : "your Amazon account"}. Press to switch.`}
            className="press group rounded-[1.5rem] lg:self-center bg-card p-4 text-left shadow-e2 ring-1 ring-ink/5 transition-shadow hover:shadow-e3"
          >
            <span className="flex items-center justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-well"><Icon className="size-[1.15rem]" aria-hidden="true" /></span>
              <ArrowLeftRight className="size-4 text-ink-muted transition-transform duration-narrative group-hover:rotate-180 lg:rotate-90 lg:group-hover:-rotate-90" aria-hidden="true" />
            </span>
            <span className="mt-3 block text-[15px] font-semibold leading-snug">{subject}</span>
            <span className="mt-0.5 block text-xs text-ink-muted">{to}</span>
          </button>
        ))}
      </div>

      <Roads leg="a" road={road} presses={presses} />

      <div className="relative z-10 grid grid-cols-2 gap-3 lg:grid-cols-1 lg:grid-rows-2 lg:gap-6">
        <article style={v({ "--tile": "44 96% 70%" })} className="tile-tone flex flex-col rounded-[1.75rem] sm:justify-center p-4 sm:p-5 lg:px-6">
          <h3 className="flex items-center gap-2 text-base font-semibold tracking-heading max-sm:flex-col max-sm:items-start sm:text-lg">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[hsl(30_30%_9%)] text-[hsl(41_90%_60%)]">
              <svg viewBox="0 0 20 20" className="size-4" aria-hidden="true"><path d="M3 5 L10 11 L17 5 M3 5 V15 H17 V5" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinejoin="round" /></svg>
            </span>
            Rootmail&apos;s
          </h3>
          <p className="mt-2 text-sm leading-relaxed">Nothing to connect. Sign up and send.</p>
          <p className="mt-2 text-[13px] leading-snug opacity-80">
            {cap !== null ? (
              <>For now: <strong className="font-semibold" data-fact>{cap}</strong> emails a day, to people who&apos;ve confirmed.</>
            ) : (
              <>{freeMonthly} emails a month are free.</>
            )}
          </p>
        </article>
        <article className="flex flex-col rounded-[1.75rem] sm:justify-center bg-[hsl(222_22%_13%)] p-4 text-[hsl(40_33%_96%)] shadow-e2 sm:p-5 lg:px-6">
          <h3 className="flex items-center gap-2 text-base font-semibold tracking-heading max-sm:flex-col max-sm:items-start sm:text-lg">
            <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/[0.12]"><Cloud className="size-4" aria-hidden="true" /></span>
            Your Amazon
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-white/85">Connect Amazon SES once. Your limit and your reputation stay yours.</p>
          <p className="mt-2 text-[13px] leading-snug text-white/65">Mailgun and SMTP connect too.</p>
        </article>
      </div>

      <Roads leg="b" road={road} presses={presses} over={over} />

      <div className="relative z-10 self-center rounded-[1.75rem] bg-card p-4 shadow-e3 ring-1 ring-ink/5 sm:p-5" aria-live="polite">
        <p className="px-1 text-sm font-semibold">One record of both</p>
        <ul className="mt-3 space-y-2">
          {MAIL.map(({ id }, i) => (
            <li key={`${id}-${presses[i]}`} className={cn("rounded-2xl px-3.5 py-3", over(i) ? "bg-stopped-tint" : "bg-well", presses[i] > 0 && "replay-row")}>
             <div className={presses[i] > 0 ? undefined : "sfx-step"} style={v({ "--t": `calc(${T[i].row} + var(--wait))` })}>
              <p className="flex items-start gap-2 text-sm font-medium leading-snug">
                <span className={cn("mt-px grid size-[1.15rem] shrink-0 place-items-center rounded-full", over(i) ? "bg-stopped text-card" : "bg-foreground text-background")}>
                  {over(i) ? <Ban className="size-3" aria-hidden="true" /> : <Check className="size-3" aria-hidden="true" />}
                </span>
                {over(i)
                  ? "More than it takes today, so nothing was sent"
                  : i === 0 ? "Accepted by Ana's mail provider" : "4,790 accepted, 22 addresses don't exist"}
              </p>
              <p className="mt-1 pl-[1.65rem] text-xs text-ink-muted">
                {over(i) ? "You find out before anyone gets half a campaign" : `Through ${road[i] === "ours" ? "Rootmail" : "your Amazon"}`}
              </p>
             </div>
            </li>
          ))}
        </ul>
        <p className="mt-3 px-1 text-xs leading-relaxed text-ink-muted">Press an email to send it the other way.</p>
      </div>
    </ScrollFx>
  );
}

/**
 * The roads between two columns. Both choices are always drawn, and the one
 * taken is the solid one. Sideways on a wide screen, downwards on a phone.
 */
function Roads({ leg, road, presses, over }: { leg: "a" | "b"; road: Road[]; presses: number[]; over?: (i: number) => boolean }) {
  // The two ends, as fractions: the first column's pair is at a quarter and
  // three quarters, and the record is one place in the middle.
  const from = (i: number, r: Road) => (leg === "a" ? [0.25, 0.75][i] : r === "ours" ? 0.25 : 0.75);
  const to = (i: number, r: Road) => (leg === "a" ? (r === "ours" ? 0.25 : 0.75) : [0.44, 0.56][i]);
  const across = (i: number, r: Road) => {
    const [y1, y2] = [from(i, r) * 400, to(i, r) * 400];
    return `M 0 ${y1} C 70 ${y1}, 106 ${y2}, 176 ${y2}`;
  };
  const down = (i: number, r: Road) => {
    const [x1, x2] = [from(i, r) * 400, to(i, r) * 400];
    return `M ${x1} 0 C ${x1} 30, ${x2} 34, ${x2} 64`;
  };
  return (
    <div aria-hidden="true" className="pointer-events-none -my-px lg:my-0">
      {([["across", "0 0 176 400", "hidden h-full w-full lg:block", "xMidYMid slice", across, 40], ["down", "0 0 400 64", "h-auto w-full lg:hidden", "xMidYMid meet", down, 30]] as const).map(([k, box, cls, fit, path, size]) => (
        <svg key={k} viewBox={box} preserveAspectRatio={fit} className={`${cls} overflow-visible`}>
          {[0, 1].map((i) =>
            (["ours", "own"] as const).map((r) =>
              r === road[i] ? null : leg === "a" ? <path key={`${i}${r}`} d={path(i, r)} className="stroke-ink/15" strokeWidth="2" strokeDasharray="1 7" strokeLinecap="round" fill="none" /> : null,
            ),
          )}
          {[0, 1].map((i) => (
            <path key={i} d={path(i, road[i])} className={over?.(i) ? "stroke-stopped/50" : "stroke-ink/35"} strokeWidth="2" strokeDasharray="6 7" strokeLinecap="round" fill="none" />
          ))}
          {[0, 1].map((i) =>
            over?.(i) ? null : (
              <g
                key={`${i}-${presses[i]}`}
                className={cn("road-plane", presses[i] > 0 && `replay-${leg}`)}
                style={v({ "--path": `path("${path(i, road[i])}")`, "--t": `calc(${T[i][leg]} + var(--wait))` })}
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
