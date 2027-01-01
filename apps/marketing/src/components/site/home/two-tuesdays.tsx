import type { CSSProperties } from "react";
import { Check, HelpCircle, Sparkles } from "lucide-react";
import { Aurora, ScrollFx } from "@rootmail/design";
import { Plane } from "./plane";

/**
 * The same email, sent two ways. The section holds still under the header
 * and the reader's own scrolling plays Tuesday forward: the usual setup says
 * "sent" and goes quiet (it fades back), while Rootmail's side fills in one
 * event at a time, its line growing as it goes, and the count climbs to five.
 * On a phone the usual way folds to one line so the whole scene fits a screen.
 *
 * With reduced motion (or before the script runs) it is a plain two-column
 * comparison with everything shown.
 */
const USUAL = [
  { at: "09:14", text: "Sent", note: "That's the last thing you'll hear." },
  { at: "", text: "Did it arrive?", note: "No way to tell." },
  { at: "", text: "Did she reply?", note: "It went to a no-reply address." },
  { at: "3 months later", text: "“I never got my confirmation.”", note: "The log was cleared weeks ago." },
];
const OURS = [
  { at: "09:14", text: "Sent from bookings@sunsetvillas.com", kind: "confirmed" },
  { at: "09:14", text: "Accepted by Ana's mail provider", kind: "confirmed" },
  { at: "11:47", text: "Ana replied about a late checkout", kind: "confirmed" },
  { at: "11:47", text: "Tomorrow's reminder cancelled itself", kind: "rootmail" },
  { at: "3 months later", text: "It's all still here, and you can prove it", kind: "rootmail" },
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
        <div className="tt-room container py-12 md:py-20">
          <div className="tt-head mx-auto max-w-2xl text-center">
            <h2 className="display-l text-balance">
              One email, <em>two very different Tuesdays.</em>
            </h2>
            <p className="lead mt-4 hidden text-balance text-ink-muted sm:block">
              Most email tools stop at &ldquo;sent&rdquo;, and many forget it within weeks. Rootmail keeps the whole story.
            </p>
          </div>

          <div className="tt-cards mx-auto mt-8 grid max-w-5xl gap-3 md:mt-12 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-4">
            {/* The usual way: says one thing, then fades into silence. */}
            <div className="tt-pad sfx-fade relative rounded-[1.75rem] bg-white/[0.1] p-5 ring-1 ring-inset ring-white/10 sm:p-8" style={v({ "--t": T[1], "--to": 0.62 })}>
              {/* Its plane leaves, and that's the last anyone sees of it. */}
              <svg aria-hidden="true" viewBox="-30 -30 60 60" className="tt-gone pointer-events-none absolute right-8 top-10 hidden size-14 overflow-visible md:block">
                <g transform="rotate(-38)"><Plane /></g>
              </svg>
              <div className="flex items-center justify-between gap-4 md:block">
                <p className="text-sm font-semibold text-ink-muted">The usual way</p>
                <p className="flex items-baseline gap-2 md:mt-4 md:gap-3">
                  <span className="display-num tt-num text-4xl leading-none text-ink-muted md:text-7xl">1</span>
                  <span className="text-sm text-ink-muted md:text-base">thing you hear</span>
                </p>
              </div>
              <p className="tt-short mt-2 text-balance text-sm text-ink-muted md:hidden">&ldquo;Sent.&rdquo; Then silence, and a log that clears itself.</p>
              <ol className="tt-list mt-8 hidden md:block">
                {USUAL.map((r, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full border border-dashed border-ink/30 text-ink-muted">
                      <HelpCircle className="size-3.5" aria-hidden="true" />
                    </span>
                    <div>
                      {r.at ? <p className="font-mono text-xs text-ink-muted">{r.at}</p> : null}
                      <p className="font-medium text-ink-muted">{r.text}</p>
                      <p className="tt-note text-sm text-ink-muted/80">{r.note}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            {/* Rootmail: fills in as Tuesday plays. */}
            <div className="tt-card tt-pad tile-tone rounded-[1.75rem] p-5 sm:p-8" style={v({ "--tile": "44 60% 97%" })}>
              <div className="flex items-center justify-between gap-4 md:block">
                <p className="whitespace-nowrap text-sm font-semibold">With rootmail</p>
                <p className="flex items-baseline gap-2 md:mt-4 md:gap-3">
                  {/* The count climbs with the events: five stacked numerals,
                      each shown while its event is the latest. */}
                  <span className="display-num tt-num relative inline-grid text-4xl leading-none md:text-7xl">
                    {OURS.map((_, i) => (
                      <span
                        key={i}
                        aria-hidden={i < OURS.length - 1 || undefined}
                        className="sfx-count col-start-1 row-start-1"
                        style={v({ "--t": i === 0 ? -1 : T[i], "--t2": i < OURS.length - 1 ? T[i + 1] : 2 })}
                      >
                        {i + 1}
                      </span>
                    ))}
                  </span>
                  <span className="whitespace-nowrap text-sm text-ink-muted md:text-base">
                    <span className="inline-grid">
                      <span aria-hidden="true" className="sfx-count col-start-1 row-start-1" style={v({ "--t": -1, "--t2": T[1] })}>thing you know<span className="hidden md:inline">, in plain words</span></span>
                      <span className="sfx-count col-start-1 row-start-1" style={v({ "--t": T[1], "--t2": 2 })}>things you know<span className="hidden md:inline">, in plain words</span></span>
                    </span>
                  </span>
                </p>
              </div>
              <ol className="tt-list tt-ours relative mt-5 md:mt-8">
                <span aria-hidden="true" className="sfx-grow absolute bottom-3 left-[13px] top-3 w-0.5 rounded-full bg-brass/50" />
                {/* The plane that draws the line: it stays with the email to the end. */}
                <span aria-hidden="true" className="tt-plane pointer-events-none absolute -left-0.5 bottom-3 top-3">
                  <svg viewBox="-30 -30 60 60" className="ml-0.5 size-7 -translate-y-1/2 overflow-visible"><g transform="rotate(90)"><Plane tone="brass" /></g></svg>
                </span>
                {OURS.map((r, i) => (
                  <li key={i} className="sfx-step tt-step relative flex gap-4" style={v({ "--rise": "0rem", "--t": T[i] - 0.06, "--t2": i < OURS.length - 1 ? T[i + 1] - 0.06 : 2 })}>
                    <span
                      className={
                        r.kind === "confirmed"
                          ? "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[hsl(30_30%_9%)] text-[hsl(41_90%_60%)] ring-4 ring-card"
                          : "mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-brass text-brass-ink ring-4 ring-card"
                      }
                    >
                      {r.kind === "confirmed" ? <Check className="size-3.5" aria-hidden="true" /> : <Sparkles className="size-3.5" aria-hidden="true" />}
                    </span>
                    <div className="tt-said">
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
