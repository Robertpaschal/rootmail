"use client";

import { useRef, useState } from "react";
import { RefreshCw } from "lucide-react";

/**
 * Scene 5, Retry safe. Press "Send again" as often as a flaky network would:
 * each press fires the same request with the same key, a pill flies into the
 * one message card and is absorbed, the request count climbs and the email
 * count stays at one. That is what `Idempotency-Key` does on the real API: a
 * retried key returns the same message instead of sending twice.
 */
export function RetrySafe() {
  const [requests, setRequests] = useState(1);
  const [shots, setShots] = useState<number[]>([]);
  const next = useRef(0);

  const fire = () => {
    setRequests((n) => n + 1);
    const id = ++next.current;
    setShots((s) => [...s.slice(-4), id]);
    window.setTimeout(() => setShots((s) => s.filter((x) => x !== id)), 900);
  };

  return (
    <div className="retry-scene">
      <p className="font-mono text-[12.5px] text-ink-muted" data-fact>Idempotency-Key: signup-ada-0042</p>
      <div className="retry-stage" aria-hidden="true">
        {shots.map((id) => (
          <span key={id} className="retry-shot">POST /v1/messages</span>
        ))}
        <div className="retry-message" key={requests}>
          <span className="retry-message-dot" />
          <span className="font-mono text-[13px]" data-fact>msg_7kq2v9xw3h</span>
        </div>
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-3">
        <div className="retry-count">
          <dt className="text-[12.5px] text-ink-muted">Requests</dt>
          <dd className="display-num mt-1 text-4xl" aria-live="polite">{requests}</dd>
        </div>
        <div className="retry-count is-one">
          <dt className="text-[12.5px] text-ink-muted">Emails sent</dt>
          <dd className="display-num mt-1 text-4xl">1</dd>
        </div>
      </dl>
      <button
        type="button"
        onClick={fire}
        className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-foreground text-sm font-semibold text-background shadow-e1 transition-transform duration-interaction ease-interaction active:scale-[0.97] sm:w-auto sm:px-6"
      >
        <RefreshCw className="size-4" aria-hidden="true" /> Send again
      </button>
    </div>
  );
}
