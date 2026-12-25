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
 * The words on each side are cut at whole words to fit their path exactly:
 * the raw text ends at the pill, the plain sentence starts at it, and neither
 * runs off the card mid-word.
 */
const IN_PATH = "M 70 250 C 230 170, 380 300, 528 214";
const OUT_PATH = "M 672 214 C 820 150, 960 300, 1150 216";

/** The longest run of whole words from `text` that fits `max` px, taken from
 *  the end (`fromEnd`, for text that flows INTO the pill) or the start. */
function fitWords(probe: SVGTextElement, text: string, max: number, fromEnd: boolean) {
  const words = text.split(" ").filter(Boolean);
  let best = "";
  for (let n = 1; n <= words.length; n++) {
    const part = (fromEnd ? words.slice(words.length - n) : words.slice(0, n)).join(" ");
    probe.textContent = part;
    if (probe.getComputedTextLength() > max) break;
    best = part;
  }
  // Never end (or start) on a separator.
  return best.replace(/^[·\s]+|[·\s]+$/g, "");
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
      // Raw: the replies just before "in-reply-to", so the reply is the last
      // thing to enter the pill; plain: starting with Cara's reply.
      const rawSource = RAW.slice(0, RAW.indexOf("in-reply-to")) + "in-reply-to <a9f2@mail>";
      const clearSource = CLEAR.slice(CLEAR.indexOf("Cara replied"));
      el.querySelector("[data-fit=raw]")!.textContent = fitWords(rawProbe, rawSource, inPath.getTotalLength() - 18, true);
      el.querySelector("[data-fit=clear]")!.textContent = fitWords(clearProbe, clearSource, outPath.getTotalLength() - 40, false);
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
        <text data-probe="raw" opacity="0" style={{ fontSize: 25, fontFamily: "var(--font-mono)" }} />
        <text data-probe="clear" opacity="0" style={{ fontSize: 28, fontWeight: 600 }} />
        <text className="fill-muted-foreground" style={{ fontSize: 25, fontFamily: "var(--font-mono)" }}>
          <textPath data-fit="raw" href="#share-in" startOffset="100%" textAnchor="end" />
        </text>
        <use href="#share-out" stroke="hsl(var(--plum))" strokeWidth="62" strokeLinecap="round" fill="none" />
        <text style={{ fontSize: 28, fontWeight: 600, fill: "hsl(40 33% 96%)" }} dy="9.5">
          <textPath data-fit="clear" href="#share-out" startOffset="22" />
        </text>
        <g transform="translate(600 214) scale(1.55)">
          <RibbonPill />
        </g>
      </svg>
    </>
  );
}
