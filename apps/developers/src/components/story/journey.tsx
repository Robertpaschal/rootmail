"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";

/**
 * Scenes 2 to 4: out, in, read, answered. One email's line, played by the
 * reader's scrolling, built to the standard of heypascal.me's scenes:
 *
 * - The composition (the line, the caption and the reader's server) pins
 *   with its heading over it, or without on a short screen, and only when it fits the
 *   SMALL viewport height (100svh, measured with a probe, so Safari's toolbar
 *   showing or hiding never resizes the scene mid-scroll). If it doesn't fit,
 *   the scene is a plain finished picture instead of a cropped one.
 * - Scroll maps to five beats. Each beat holds still for most of its stretch
 *   and moves to the next in a short eased window, so at almost every point
 *   of the scroll the frame is complete: every row of the server is always
 *   there, drawn dashed until its webhook arrives, per the line law.
 * - Reduced motion, no script or a short screen: the finished line, every
 *   event confirmed and every caption shown as a list.
 */
const STOPS = [
  { name: "Accepted", state: "witnessed", event: null, beat: "Rootmail took it, checked it and queued it." },
  { name: "Sent", state: "witnessed", event: "message.sent", beat: "The provider accepted it for delivery." },
  { name: "Delivered", state: "witnessed", event: "message.delivered", beat: "Ada's mail server took it in." },
  { name: "Opened", state: "inferred", event: "message.opened", beat: "A tracking pixel loaded. A good guess, not proof." },
  { name: "Replied", state: "witnessed", event: "message.received", beat: "Ada wrote back. The reply is in the thread." },
] as const;
const LAST = STOPS.length - 1;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const smooth = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};

export function Journey() {
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sec = section.current;
    const tr = track.current;
    const pn = panel.current;
    const hd = head.current;
    if (!sec || !tr || !pn || !hd) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:100svh;visibility:hidden;pointer-events:none;contain:strict";
    document.body.append(probe);

    let pinned = false;
    let top = 0;
    let panelH = 0;
    let near = false;
    let frame = 0;
    let lastPos = -1;

    const paint = (pos: number) => {
      if (pos === lastPos) return;
      lastPos = pos;
      sec.style.setProperty("--beat-pos", pos.toFixed(4));
      sec.dataset.beat = String(Math.round(pos));
    };

    const update = () => {
      frame = 0;
      if (!pinned) return;
      const r = tr.getBoundingClientRect();
      const surplus = r.height - panelH;
      const progress = surplus > 0 ? clamp((top - r.top) / surplus) : 0;
      const t = progress * LAST;
      let pos = 0;
      for (let k = 0; k < LAST; k++) pos += smooth((t - k - 0.3) / 0.4);
      paint(pos);
    };
    const schedule = () => {
      if (!frame && near) frame = requestAnimationFrame(update);
    };

    const configure = () => {
      sec.removeAttribute("data-pinned");
      tr.style.height = "";
      pn.style.top = "";
      const vh = probe.getBoundingClientRect().height || window.innerHeight;
      // The variable is in rem, and a custom property is read back as written.
      top = (parseFloat(getComputedStyle(sec).getPropertyValue("--journey-top")) || 5.75) * parseFloat(getComputedStyle(document.documentElement).fontSize);
      if (reduced.matches) {
        pinned = false;
        sec.dataset.linear = "";
        paint(LAST);
        return;
      }
      delete sec.dataset.linear;
      sec.dataset.pinned = "";
      panelH = pn.getBoundingClientRect().height;
      const headH = hd.getBoundingClientRect().height;
      pinned = panelH - headH + top + 16 <= vh;
      if (pinned) {
        // With room, the heading stays over the scene and the two are held in
        // the middle of the screen. Without, the heading goes up under the bar.
        top = panelH + top + 16 <= vh ? Math.max(top, 64 + (vh - 64 - panelH) / 2) : top - headH;
        pn.style.top = `${top}px`;
        tr.style.height = `${panelH + Math.max(1000, vh * 1.6)}px`;
        lastPos = -1;
        update();
      } else {
        sec.removeAttribute("data-pinned");
        sec.dataset.linear = "";
        paint(LAST);
      }
    };

    const io = new IntersectionObserver(
      ([e]) => {
        near = e.isIntersecting;
        schedule();
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(sec);
    let resizeTimer = 0;
    const onResize = () => {
      clearTimeout(resizeTimer);
      // Width changes reflow the panel; height alone (Safari's toolbar) doesn't,
      // because the scene is sized from the small viewport.
      resizeTimer = window.setTimeout(configure, 150);
    };
    let lastW = window.innerWidth;
    const onWinResize = () => {
      if (window.innerWidth !== lastW) {
        lastW = window.innerWidth;
        onResize();
      }
    };
    configure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", onWinResize);
    window.addEventListener("orientationchange", onResize);
    reduced.addEventListener("change", configure);
    document.fonts?.ready.then(configure).catch(() => undefined);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", onWinResize);
      window.removeEventListener("orientationchange", onResize);
      reduced.removeEventListener("change", configure);
      probe.remove();
    };
  }, []);

  return (
    <section
      ref={section}
      className="slab ground-ink journey relative isolate"
      aria-labelledby="journey-title"
      data-linear=""
      style={{ "--beat-pos": LAST } as CSSProperties}
    >
      <div className="pt-14 md:pt-20" />
      <div ref={track} className="journey-track-scroll">
        <div ref={panel} className="journey-panel container">
          <div ref={head} className="journey-head">
            <p className="font-mono text-[12.5px] uppercase tracking-[0.14em] text-brass-text" data-fact>
              After the call
            </p>
            <h2 id="journey-title" className="display-l mt-3 max-w-[16ch] text-balance">
              Then it tells you <em>every step.</em>
            </h2>
          </div>
          <div className="journey-stage">
            <div>
              {/* The line. */}
              <div className="journey-line" aria-hidden="true">
                <span className="journey-base" />
                <span className="journey-fill" />
                {STOPS.map((s, i) => (
                  <span
                    key={s.name}
                    className="journey-stop"
                    data-state={s.state}
                    style={{ "--i": i, "--x": `${(i / LAST) * 100}%` } as CSSProperties}
                  >
                    <span className="journey-node" />
                    <span className="journey-name">{s.name}</span>
                  </span>
                ))}
                <span className="journey-dot">
                  <svg viewBox="0 0 24 24">
                    <path d="M3 6.5h18v11H3z" fill="currentColor" />
                    <path d="m3.5 7 8.5 6.5L20.5 7" fill="none" stroke="hsl(var(--ink))" strokeWidth="1.4" strokeLinejoin="round" />
                  </svg>
                </span>
              </div>

              {/* One caption at a time while pinned; a list otherwise. */}
              <ol className="journey-beats">
                {STOPS.map((s, i) => (
                  <li key={s.name} className="journey-beat" style={{ "--i": i } as CSSProperties}>
                    <span className="journey-beat-name">{s.name}.</span> {s.beat}
                  </li>
                ))}
              </ol>
            </div>

            {/* The reader's server. Every row is always there: dashed until its
                webhook arrives, then confirmed (or "a guess" for opens). */}
            <div className="journey-server">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold">Your server</p>
                <p className="font-mono text-[12px] text-ink-muted" data-fact>
                  POST /hooks/rootmail
                </p>
              </div>
              <ul className="mt-3 space-y-1.5">
                {STOPS.map((s, i) =>
                  s.event ? (
                    <li key={s.event} className="journey-event" data-state={s.state} style={{ "--i": i } as CSSProperties}>
                      <span className="journey-event-dot" aria-hidden="true" />
                      <code className="font-mono text-[13px]" data-fact>
                        {s.event}
                      </code>
                      <span className="journey-event-tag ml-auto text-[12px]">
                        <span className="journey-when-done">{s.state === "inferred" ? "a guess" : "confirmed"}</span>
                        <span className="journey-when-wait" aria-hidden="true">
                          waiting
                        </span>
                      </span>
                    </li>
                  ) : null,
                )}
              </ul>
              <div className="journey-reply" style={{ "--i": LAST } as CSSProperties}>
                <div className="journey-when-done">
                  <p className="text-[12px] text-ink-muted">Ada · reply</p>
                  <p className="mt-0.5 text-[14.5px] leading-snug">Thanks, I&apos;m in. Where do I find the settings?</p>
                </div>
                <p className="journey-when-wait self-center text-[13px] text-ink-muted" aria-hidden="true">
                  No reply yet
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="pb-14 md:pb-20" />
    </section>
  );
}
