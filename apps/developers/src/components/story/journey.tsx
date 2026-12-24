import type { CSSProperties } from "react";
import { ScrollFx } from "@rootmail/design";

/**
 * Scenes 2 to 4: out, in, read, answered. One email's line, played by the
 * reader's scrolling. The envelope travels from accepted to replied; each node
 * fills as it passes, solid where a provider confirmed it and hollow where we
 * only guessed (opened), as the line law says. Beside it, the reader's own
 * server takes each webhook as it would arrive. One caption at a time says
 * what just happened, in plain words.
 *
 * Without motion (or before the script runs) every node, event and the reply
 * are shown at once: the finished line.
 */
const STOPS = [
  { at: 0.04, name: "Accepted", state: "witnessed", event: null, beat: "Rootmail took it, checked it and queued it." },
  { at: 0.26, name: "Sent", state: "witnessed", event: "message.sent", beat: "The provider accepted it for delivery." },
  { at: 0.48, name: "Delivered", state: "witnessed", event: "message.delivered", beat: "Ada's mail server took it in." },
  { at: 0.68, name: "Opened", state: "inferred", event: "message.opened", beat: "A tracking pixel loaded. A good guess, not proof." },
  { at: 0.88, name: "Replied", state: "witnessed", event: "message.received", beat: "Ada wrote back. The reply is in the thread." },
] as const;

export function Journey() {
  return (
    <section className="slab ground-ink lit-edge relative isolate overflow-clip" aria-labelledby="journey-title">
      <ScrollFx mode="pin" className="sfx-pin journey" style={{ "--pin-h": "340vh" } as CSSProperties}>
        <div className="sfx-stage">
          <div className="container grid gap-8 py-12 md:py-16 lg:grid-cols-[1.25fr_1fr] lg:items-center lg:gap-12">
            <div>
              <p className="font-mono text-[12.5px] uppercase tracking-[0.14em] text-brass-text" data-fact>After the call</p>
              <h2 id="journey-title" className="display-l mt-3 max-w-[16ch] text-balance">
                Then it tells you <em>every step.</em>
              </h2>

              {/* The line. */}
              <div className="journey-track mt-10" aria-hidden="true">
                <span className="journey-base" />
                <span className="journey-fill" />
                {STOPS.map((s) => (
                  <span
                    key={s.name}
                    className="journey-stop"
                    data-state={s.state}
                    style={{ "--t": s.at, "--x": `${s.at * 100}%` } as CSSProperties}
                  >
                    <span className="journey-node" />
                    <span className="journey-name">{s.name}</span>
                  </span>
                ))}
                <span className="journey-dot">
                  <svg viewBox="0 0 24 24"><path d="M3 6.5h18v11H3z" fill="currentColor" /><path d="m3.5 7 8.5 6.5L20.5 7" fill="none" stroke="hsl(var(--ink))" strokeWidth="1.4" strokeLinejoin="round" /></svg>
                </span>
              </div>

              {/* One caption at a time; without motion they read as a list. */}
              <ol className="journey-beats mt-14">
                {STOPS.map((s, i) => (
                  <li
                    key={s.name}
                    className="journey-beat"
                    style={{ "--t": s.at, "--t2": STOPS[i + 1]?.at ?? 2 } as CSSProperties}
                  >
                    <span className="journey-beat-name">{s.name}.</span> {s.beat}
                  </li>
                ))}
              </ol>
            </div>

            {/* The reader's server, taking each webhook. */}
            <div className="journey-server">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Your server</p>
                <p className="font-mono text-[12px] text-ink-muted" data-fact>POST /hooks/rootmail</p>
              </div>
              <ul className="mt-4 space-y-2">
                {STOPS.filter((s) => s.event).map((s) => (
                  <li key={s.event} className="journey-event sfx-step" data-state={s.state} style={{ "--t": s.at, "--k": 14 } as CSSProperties}>
                    <span className="journey-event-dot" aria-hidden="true" />
                    <code className="font-mono text-[13px]" data-fact>{s.event}</code>
                    <span className="ml-auto text-[12.5px] text-ink-muted">{s.state === "inferred" ? "a guess" : "confirmed"}</span>
                  </li>
                ))}
              </ul>
              <div className="journey-reply sfx-step" style={{ "--t": 0.9, "--k": 12 } as CSSProperties}>
                <p className="text-[12.5px] text-ink-muted">Ada · reply</p>
                <p className="mt-1 text-[15px] leading-snug">Thanks, I&apos;m in. Where do I find the settings?</p>
              </div>
            </div>
          </div>
        </div>
      </ScrollFx>
    </section>
  );
}
