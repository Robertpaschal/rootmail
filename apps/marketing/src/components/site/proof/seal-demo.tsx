"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, Stamp } from "lucide-react";

/**
 * The seal, as something you can try to break. The visitor edits the email
 * after it was sent; the fingerprint under it is worked out again on every
 * keystroke with the same SHA-256 the product uses, and stops matching the one
 * taken at sending. Nothing is sent anywhere: it all happens in the page.
 *
 * Without JavaScript, and until the first edit, the record shows sealed.
 */
const SENT = "Hi Ana, your booking is confirmed for 14 to 17 March. The deposit of $120 is refundable until 1 March.";
/** SHA-256 of SENT, so the first paint already shows the true fingerprint. */
const SENT_PRINT = "231ddcd24057a367fe5c0933b8387c63ab5c8f7ea3adab73f855bbb1e0ddea50";

async function fingerprint(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

const short = (hash: string) => `${hash.slice(0, 12)}…${hash.slice(-6)}`;

export function SealDemo() {
  const [text, setText] = useState(SENT);
  const [print, setPrint] = useState(SENT_PRINT);
  const latest = useRef(0);
  const intact = print === SENT_PRINT;

  useEffect(() => {
    const turn = ++latest.current;
    void fingerprint(text).then((p) => {
      if (turn === latest.current) setPrint(p);
    });
  }, [text]);

  return (
    <div className="relative">
      <div aria-hidden="true" className="absolute -inset-2 -z-10 -rotate-1 rounded-[2.25rem] bg-brass/25" />
      <div className="rounded-[2rem] bg-card p-5 text-left shadow-e3 sm:p-7">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-mono text-[12.5px] text-ink-muted" data-fact>Tue 09:14:06 · to ana@cafe-lumen.com</p>
            <p className="mt-1 text-[1.15rem] font-semibold tracking-heading">Your booking is confirmed</p>
          </div>
          <span
            data-intact={intact}
            className="seal-mark grid size-[4.5rem] shrink-0 place-items-center rounded-full border-2 text-center text-[9.5px] font-bold uppercase leading-tight tracking-wider"
          >
            <span>
              <Stamp className="mx-auto mb-0.5 size-4" aria-hidden="true" />
              {intact ? "sealed" : "broken"}
            </span>
          </span>
        </div>
        <label htmlFor="seal-body" className="mt-5 block text-[14px] font-medium">
          Change a word, or the amount
        </label>
        <textarea
          id="seal-body"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={4}
          spellCheck={false}
          className="mt-2 w-full resize-none rounded-2xl bg-well px-4 py-3 text-[16px] leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <dl className="mt-4 grid gap-2 text-[14px]">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="text-ink-muted">Taken when it was sent</dt>
            <dd className="font-mono text-[13px]">{short(SENT_PRINT)}</dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <dt className="text-ink-muted">What you&apos;re showing now</dt>
            <dd className={intact ? "font-mono text-[13px]" : "font-mono text-[13px] font-semibold text-stopped"}>{short(print)}</dd>
          </div>
        </dl>
        <div className="mt-4 flex min-h-11 flex-wrap items-center justify-between gap-3">
          <p role="status" className="max-w-[34ch] text-[14.5px] leading-snug">
            {intact ? "The two match, so this is the email that was sent." : "They don't match. This isn't the email that was sent, and anyone can see it."}
          </p>
          {!intact && (
            <button type="button" onClick={() => setText(SENT)} className="inline-flex h-11 items-center gap-2 rounded-full bg-muted px-4 text-[14px] font-medium">
              <RotateCcw className="size-4" aria-hidden="true" /> Put it back
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
