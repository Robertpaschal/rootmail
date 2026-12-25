"use client";

import { useLayoutEffect, useRef } from "react";
import { Aurora } from "@rootmail/design";
import { CLEAR, RAW, RibbonPill } from "../home/ribbon";

/**
 * rootmail.io's share card: the home page's own opening, laid out for a
 * 1200x630 card. The headline, then the stream: raw provider replies running
 * into the Rootmail pill and leaving as plain sentences on the dark ribbon,
 * drawn with the hero's own text, pill and ribbon (home/ribbon.tsx), larger,
 * so it reads at the size a chat shows a link.
 *
 * The words on each side are whole replies and whole sentences, fitted to
 * their path: the raw text ends at the pill, the plain sentence starts just
 * after it, and nothing is cut by the pill or the card's edge.
 */
const IN_PATH = "M 40 236 C 200 160, 340 280, 492 214";
const OUT_PATH = "M 708 214 C 850 150, 990 290, 1192 206";

/** The most whole pieces of `text` (split on " · ", so whole replies and whole
 *  sentences) that fit `max` px, taken from the end (`fromEnd`, for text that
 *  flows INTO the pill) or the start. If not even one piece fits, the type
 *  steps down a pixel at a time until it does, so no piece is ever cut. */
function fitPieces(probe: SVGTextElement, target: SVGTextElement, text: string, max: number, fromEnd: boolean) {
  const pieces = text.split(" · ").map((p) => p.trim()).filter(Boolean);
  let size = parseFloat(target.style.fontSize);
  for (; size >= 18; size -= 1) {
    probe.style.fontSize = `${size}px`;
    let best = "";
    for (let n = 1; n <= pieces.length; n++) {
      const part = (fromEnd ? pieces.slice(pieces.length - n) : pieces.slice(0, n)).join(" · ");
      probe.textContent = part;
      if (probe.getComputedTextLength() > max) break;
      best = part;
    }
    if (best) {
      target.style.fontSize = `${size}px`;
      return best;
    }
  }
  return "";
}

export function HomeShareCard() {
  const svg = useRef<SVGSVGElement>(null);
  useLayoutEffect(() => {
    const el = svg.current;
    if (!el) return;
    const fit = () => {
      const inPath = el.querySelector<SVGPathElement>("#share-in")!;
      const outPath = el.querySelector<SVGPathElement>("#share-out")!;
      const rawProbe = el.querySelector<SVGTextElement>("[data-probe=raw]")!;
      const clearProbe = el.querySelector<SVGTextElement>("[data-probe=clear]")!;
      // Raw: the provider codes that end with the reply's header, so the reply
      // is the last thing into the pill; plain: starting with Cara's reply.
      const rawSource = RAW.slice(0, RAW.indexOf("in-reply-to")) + "in-reply-to <a9f2@mail>";
      const clearSource = CLEAR.slice(CLEAR.indexOf("Cara replied"));
      const rawText = el.querySelector<SVGTextElement>("[data-text=raw]")!;
      const clearText = el.querySelector<SVGTextElement>("[data-text=clear]")!;
      el.querySelector("[data-fit=raw]")!.textContent = fitPieces(rawProbe, rawText, rawSource, inPath.getTotalLength() - 24, true);
      el.querySelector("[data-fit=clear]")!.textContent = fitPieces(clearProbe, clearText, clearSource, outPath.getTotalLength() - 64, false);
      document.documentElement.dataset.shareReady = "";
    };
    document.fonts.ready.then(fit);
  }, []);

  return (
    <>
      <Aurora colors={["var(--brass)", "14 90% 64%", "262 70% 66%"]} alpha={0.3} size="70%" />
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_30%,black,transparent)]" />

      <h1 className="display-xl absolute inset-x-0 top-[112px] text-center !text-[78px] !leading-[0.98]">
        Send your business&apos;s email.
        <br />
        <em>See what happens next.</em>
      </h1>

      <svg ref={svg} viewBox="0 0 1200 360" className="absolute inset-x-0 bottom-0 h-[360px] w-[1200px] overflow-visible" aria-hidden="true">
        <defs>
          <path id="share-in" d={IN_PATH} />
          <path id="share-out" d={OUT_PATH} />
        </defs>
        <text data-probe="raw" opacity="0" style={{ fontSize: 23, fontFamily: "var(--font-mono)" }} />
        <text data-probe="clear" opacity="0" style={{ fontSize: 28, fontWeight: 600 }} />
        <text data-text="raw" className="fill-muted-foreground" style={{ fontSize: 23, fontFamily: "var(--font-mono)" }}>
          <textPath data-fit="raw" href="#share-in" startOffset="100%" textAnchor="end" />
        </text>
        <use href="#share-out" stroke="hsl(var(--plum))" strokeWidth="62" strokeLinecap="round" fill="none" />
        <text data-text="clear" style={{ fontSize: 27, fontWeight: 600, fill: "hsl(40 33% 96%)" }} dy="9.5">
          <textPath data-fit="clear" href="#share-out" startOffset="26" />
        </text>
        <g transform="translate(600 214) scale(1.4)">
          <RibbonPill />
        </g>
      </svg>
    </>
  );
}
