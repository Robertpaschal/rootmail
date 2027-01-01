"use client";

import { useEffect, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Scene 1, Send. The lines a developer writes to send for one customer, in a card you can run.
 * Press Run (or let it run itself the first time it comes into view): the
 * code dims, an envelope lifts out of the card, drops onto the line under it,
 * and the API's answer writes itself beside it. Run again replays it.
 *
 * The call is the real API route, sent with plain fetch so it reads the same in
 * any stack, and the answer is the real shape: HTTP 202 with a message id. Under reduced motion the card opens on
 * the finished state.
 */
const CODE: { t: string; c?: string }[][] = [
  [{ t: "await ", c: "k" }, { t: "fetch", c: "f" }, { t: "(" }],
  [{ t: "  " }, { t: '"https://api.rootmail.io/v1/messages"', c: "s" }, { t: "," }],
  [{ t: "  {" }],
  [{ t: "    method: " }, { t: '"POST"', c: "s" }, { t: "," }],
  [{ t: "    headers: { ...key, " }],
  [{ t: "      " }, { t: '"X-Rootmail-Subtenant"', c: "s" }, { t: ": customer }," }],
  [{ t: "    body: " }, { t: "JSON", c: "v" }, { t: "." }, { t: "stringify", c: "f" }, { t: "({" }],
  [{ t: "      to: " }, { t: '"ada@example.com"', c: "s" }, { t: "," }],
  [{ t: "      subject: " }, { t: '"Welcome aboard"', c: "s" }, { t: "," }],
  [{ t: "      html," }],
  [{ t: "    })," }],
  [{ t: "  }," }],
  [{ t: ");" }],
];

type Phase = "idle" | "running" | "done";

export function SendCard() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [typed, setTyped] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const answer = "202 Accepted · msg_7kq2v9xw3h";

  const clear = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };

  const run = () => {
    clear();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("done");
      setTyped(answer.length);
      return;
    }
    setTyped(0);
    setPhase("running");
    timers.current.push(
      window.setTimeout(() => {
        setPhase("done");
        for (let i = 1; i <= answer.length; i++) {
          timers.current.push(window.setTimeout(() => setTyped(i), i * 28));
        }
      }, 1100),
    );
  };

  // Plays once, by itself, the first time the card is on screen.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPhase("done");
      setTyped(answer.length);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          io.disconnect();
          timers.current.push(window.setTimeout(run, 700));
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={root} className="send-scene" data-phase={phase}>
      <div className="send-card">
        <div className="flex items-center justify-between px-4 pt-3.5">
          <span className="font-mono text-[12.5px] text-ink-muted" data-fact>send.ts</span>
          <button
            type="button"
            onClick={run}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-brass px-3.5 text-[13px] font-semibold text-brass-ink shadow-e1 transition-transform duration-interaction ease-interaction active:scale-95"
          >
            {phase === "done" ? <RotateCcw className="size-3.5" aria-hidden="true" /> : <Play className="size-3.5" aria-hidden="true" />}
            {phase === "done" ? "Run again" : "Run"}
          </button>
        </div>
        <pre className="send-code" aria-label="Sending an email with one HTTPS request">
          <code>
            {CODE.map((line, i) => (
              <span key={i} className="block min-h-[1.5em]">
                {line.map((tok, j) => (
                  <span key={j} className={tok.c ? `tok-${tok.c}` : undefined}>{tok.t}</span>
                ))}
              </span>
            ))}
          </code>
        </pre>
        <span className="send-envelope" aria-hidden="true">
          <svg viewBox="0 0 24 24" className="size-5"><path d="M3 6.5h18v11H3z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="m3.5 7 8.5 6.5L20.5 7" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
        </span>
      </div>

      <div className="send-rail" aria-live="polite">
        <span className="send-rail-line" aria-hidden="true" />
        <span className={cn("send-node", phase !== "idle" && "is-on")} aria-hidden="true" />
        <p className="send-answer font-mono text-[13px]" data-fact>
          <span className="sr-only">{phase === "done" ? answer : ""}</span>
          <span aria-hidden="true">{answer.slice(0, typed)}</span>
          {phase === "done" && typed < answer.length ? <span className="send-caret" aria-hidden="true" /> : null}
        </p>
      </div>
    </div>
  );
}
