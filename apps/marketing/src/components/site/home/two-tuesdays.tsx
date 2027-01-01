import type { CSSProperties } from "react";
import { Check, HelpCircle, Sparkles } from "lucide-react";
import { Aurora, ScrollFx } from "@rootmail/design";

/**
 * The same bad list, landing on two platforms. The section holds still under
 * the header and the reader's own scrolling plays Tuesday forward: the usual
 * setup has one account for everyone, so everyone stops (it fades back), while
 * Rootmail's side fills in one event at a time, its line growing as it goes,
 * and the count climbs to five. The steps are the product's own: told past 5%
 * bounced, slowed past 8%, paused past 10%, looked at every 15 minutes.
 * On a phone the usual way folds to one line so the whole scene fits a screen.
 *
 * With reduced motion (or before the script runs) it is a plain two-column
 * comparison with everything shown.
 */
const USUAL = [
  { at: "09:14", text: "One customer uploads a bought list", note: "It goes out beside everyone else's mail." },
  { at: "—", text: "Whose bounces are these?", note: "There's one number for the whole account." },
  { at: "—", text: "Amazon pauses your account", note: "Every customer stops at once." },
  { at: "Next morning", text: "“Why has our email stopped?”", note: "You hear it from the ones who did nothing wrong." },
];
const OURS = [
  { at: "09:14", text: "Northlake Gym uploads a bought list", kind: "confirmed" },
  { at: "09:30", text: "6% bounced, so you get an email", kind: "rootmail" },
  { at: "09:45", text: "Past 8%, the gym slows to 60 an hour", kind: "rootmail" },
  { at: "10:00", text: "Past 10%, the gym is paused", kind: "rootmail" },
  { at: "10:00", text: "Sunset Villas and Harbour Clinic keep sending", kind: "confirmed" },
] as const;

/** Where each of Rootmail's five events lands along the scroll (0–1). */
const T = [0.12, 0.27, 0.42, 0.57, 0.72];
const v = (o: Record<string, string | number>) => o as CSSProperties;

export function TwoTuesdays() {
  return (
    <ScrollFx
      as="section"
      mode="pin"
      className="sfx-pin slab ground-ink ground-dusk relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]"
      style={v({ "--pin-h": "330vh" })}
    >
      <div className="sfx-stage">
        <Aurora colors={["var(--brass)", "345 70% 58%", "262 70% 62%"]} alpha={0.3} size="75%" />
        {/* The day itself, set huge in outline behind everything and sliding
            sideways as Tuesday plays. */}
        <span
          aria-hidden="true"
          className="outline-word sfx-drift pointer-events-none absolute bottom-[-0.12em] left-0 -z-10 whitespace-nowrap font-sans text-[clamp(6rem,22vw,18rem)] font-bold leading-none tracking-[-0.06em] text-transparent [-webkit-text-stroke:1.5px_hsl(var(--ink)/0.09)]"
          style={v({ "--dx": "-45vw" })}
          data-word="Tuesday 09:14"
        />
        <div aria-hidden="true" className="sfx-drift pointer-events-none absolute -left-40 top-0 -z-10 h-[30rem] w-[40rem] rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.22),transparent)]" style={v({ "--dx": "18rem", "--dy": "8rem" })} />
        <div className="container py-12 md:py-20">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="display-l text-balance">
              One bad list, <em>two very different Tuesdays.</em>
            </h2>
            <p className="lead mt-4 hidden text-ink-muted sm:block">
              On most setups every customer shares one reputation. Here each has their own, and only one of them has a bad day.
            </p>
          </div>

          <div className="mx-auto mt-8 grid max-w-5xl gap-3 md:mt-12 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-4">
            {/* The usual way: says one thing, then fades into silence. */}
            <div className="sfx-fade rounded-[1.75rem] bg-white/[0.1] p-5 ring-1 ring-inset ring-white/10 sm:p-8" style={v({ "--t": T[1], "--to": 0.62 })}>
              <div className="flex items-center justify-between gap-4 md:block">
                <p className="text-sm font-semibold text-ink-muted">The usual way</p>
                <p className="flex items-baseline gap-2 md:mt-4 md:gap-3">
                  <span className="display-num text-4xl leading-none text-ink-muted md:text-7xl">1</span>
                  <span className="text-sm text-ink-muted md:text-base">list stops everyone</span>
                </p>
              </div>
              <p className="mt-2 text-sm text-ink-muted md:hidden">One account for everyone. Amazon pauses it, and every customer stops.</p>
              <ol className="mt-8 hidden space-y-5 md:block">
                {USUAL.map((r, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-ink/30 text-ink-muted">
                      <HelpCircle className="size-3.5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="font-mono text-xs text-ink-muted">{r.at}</p>
                      <p className="font-medium text-ink-muted">{r.text}</p>
                      <p className="text-sm text-ink-muted/80">{r.note}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {/* Rootmail: fills in as Tuesday plays. */}
            <div className="tt-card tile-tone rounded-[1.75rem] p-5 sm:p-8" style={v({ "--tile": "44 60% 97%" })}>
              <div className="flex items-center justify-between gap-4 md:block">
                <p className="text-sm font-semibold">With rootmail</p>
                <p className="flex items-baseline gap-2 md:mt-4 md:gap-3">
                  {/* The count climbs with the events: five stacked numerals,
                      each shown while its event is the latest. */}
                  <span className="display-num relative inline-grid text-4xl leading-none md:text-7xl">
                    {OURS.map((_, i) => (
                      <span
                        key={i}
                        aria-hidden={i < OURS.length - 1 || undefined}
                        className="sfx-count col-start-1 row-start-1"
                        style={v({ "--t": i === 0 ? 0 : T[i], "--t2": i < OURS.length - 1 ? T[i + 1] : 2 })}
                      >
                        {i + 1}
                      </span>
                    ))}
                  </span>
                  <span className="text-sm text-ink-muted md:text-base">things you see, one customer paused</span>
                </p>
              </div>
              <ol className="relative mt-5 space-y-3 md:mt-8 md:space-y-5">
                <span aria-hidden="true" className="sfx-grow absolute bottom-3 left-[13px] top-3 w-0.5 rounded-full bg-brass/50" />
                {OURS.map((r, i) => (
                  <li key={i} className="sfx-step tt-step relative flex gap-4" style={v({ "--t": T[i] - 0.06, "--t2": i < OURS.length - 1 ? T[i + 1] - 0.06 : 2 })}>
                    <span
                      className={
                        r.kind === "confirmed"
                          ? "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[hsl(30_30%_9%)] text-[hsl(41_90%_60%)] ring-4 ring-card"
                          : "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brass text-brass-ink ring-4 ring-card"
                      }
                    >
                      {r.kind === "confirmed" ? <Check className="size-3.5" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                    </span>
                    <div>
                      <p className="font-mono text-xs text-ink-muted">{r.at}</p>
                      <p className="text-[15px] font-medium md:text-base">{r.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </div>
    </ScrollFx>
  );
}
