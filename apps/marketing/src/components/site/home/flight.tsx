import type { CSSProperties } from "react";
import { ScrollFx } from "@rootmail/design";
import { Plane } from "./plane";

/**
 * One email, followed down the page (owner, 1 Jan 2027: "a good scroll parallax
 * story ... spread out through the marketing").
 *
 * The page is already about what happens to an email after you press send, so
 * that email is who you follow. It crosses each seam between two sections as a
 * paper plane: it leaves, one of its siblings comes back and is caught, a reply
 * flies home, and the planes that land on the footer's letters are where it all
 * ends up. Your scrolling flies it, both ways.
 *
 * A crossing lives in the empty band between two sections and takes no room of
 * its own, so it never covers a word. It is a picture and nothing else: every
 * fact in it is also written in a section. Only one variable changes while you
 * scroll (`--p`, see ScrollFx). With reduced motion, or before the script runs,
 * the plane has already landed and its trail is drawn.
 */
type Leg = {
  /** Wide drawing, 1200 x 200. Phone drawing, 390 x 130. */
  wide: string;
  phone: string;
  tone?: "paper" | "brass";
  /** Flying right to left. */
  back?: boolean;
  tag?: string;
};

const LEGS = {
  leaves: {
    wide: "M 90 78 C 250 10, 380 200, 560 138 S 700 14, 770 84 S 700 168, 660 112 S 860 60, 1120 148",
    phone: "M 24 34 C 90 0, 130 118, 205 76 S 262 6, 236 50 S 300 96, 366 74",
    tag: "09:14:02",
  },
  arrives: {
    wide: "M 1110 -10 C 940 70, 800 -40, 620 30 S 300 96, 120 34",
    phone: "M 366 6 C 300 62, 230 -14, 170 34 S 80 72, 26 40",
    back: true,
  },
  reply: {
    wide: "M 1120 168 C 960 60, 860 200, 690 116 S 560 44, 520 112 S 640 172, 600 112 S 300 80, 80 150",
    phone: "M 368 92 C 300 10, 250 120, 190 62 S 150 8, 140 50 S 90 90, 24 52",
    tone: "brass",
    back: true,
    tag: "11:47, a reply",
  },
  home: {
    wide: "M 110 30 C 320 150, 480 10, 640 80 S 930 190, 1090 100",
    phone: "M 26 26 C 110 110, 170 6, 230 60 S 320 116, 364 80",
  },
} satisfies Record<string, Leg>;

const v = (o: Record<string, string | number>) => o as CSSProperties;

export function Flight({ leg }: { leg: keyof typeof LEGS }) {
  const l: Leg = LEGS[leg];
  return (
    <div aria-hidden="true" className="pointer-events-none relative z-20 h-0">
      <ScrollFx mode="pass" className="flight absolute inset-x-0 top-0 mx-auto max-w-[84rem] -translate-y-1/2">
        <Drawing id={`${leg}-w`} d={l.wide} box="0 0 1200 200" size={46} leg={l} className="hidden md:block" />
        <Drawing id={`${leg}-p`} d={l.phone} box="0 0 390 130" size={31} leg={l} className="md:hidden" />
      </ScrollFx>
    </div>
  );
}

function Drawing({ id, d, box, size, leg, className }: { id: string; d: string; box: string; size: number; leg: Leg; className: string }) {
  const path = v({ "--path": `path("${d}")` });
  return (
    <svg viewBox={box} className={`h-auto w-full overflow-visible ${className}`}>
      <defs>
        <mask id={`fl-${id}`} maskUnits="userSpaceOnUse" x="-20" y="-40" width="1240" height="280">
          <path d={d} pathLength={1} className="flight-reveal" stroke="#fff" strokeWidth="14" fill="none" />
        </mask>
      </defs>
      <path d={d} mask={`url(#fl-${id})`} className="flight-trail" strokeWidth={size / 18} strokeDasharray={`${size / 6} ${size / 4.4}`} strokeLinecap="round" fill="none" />
      <g className="flight-plane" style={path}>
        {/* Heading left, the turned plane would be upside down. */}
        <g transform={leg.back ? "scale(1 -1)" : undefined}>
          <Plane tone={leg.tone} size={size} />
        </g>
      </g>
      {leg.tag ? (
        <g className="flight-tag" style={path}>
          <Tag text={leg.tag} size={size} />
        </g>
      ) : null}
    </svg>
  );
}

function Tag({ text, size, tone }: { text: string; size: number; tone?: "stopped" }) {
  const f = size * 0.32;
  const w = text.length * f * 0.6 + f * 1.5;
  return (
    <g transform={`translate(0 ${-size * 0.95})`}>
      <rect x={-w / 2} y={-f} width={w} height={f * 2} rx={f} fill={tone === "stopped" ? "hsl(6 64% 40%)" : "#1B1714"} />
      <text textAnchor="middle" y={f * 0.35} fill="#FBF6EC" style={{ fontSize: f, fontWeight: 600, fontFamily: "var(--font-mono)" }}>{text}</text>
    </g>
  );
}

/**
 * The sibling that can't be delivered: it meets an address that isn't there,
 * comes tumbling back and is caught before it can do any harm. Three parts on
 * one clock: the flight out, the knock, the fall into the tray.
 */
export function BouncedFlight() {
  return (
    <div aria-hidden="true" className="pointer-events-none relative z-20 h-0">
      <ScrollFx mode="pass" className="flight absolute inset-x-0 top-0 mx-auto max-w-[84rem] -translate-y-1/2">
        <Bounce id="w" out="M 120 135 C 280 76, 480 172, 760 104" back="M 760 104 C 700 62, 610 72, 566 142" hit={[792, 99]} tray={[566, 162]} box="0 0 1200 200" size={46} className="hidden md:block" />
        <Bounce id="p" out="M 22 84 C 90 42, 160 102, 292 54" back="M 292 54 C 262 26, 214 38, 196 92" hit={[314, 50]} tray={[196, 106]} box="0 0 390 130" size={31} className="md:hidden" />
      </ScrollFx>
    </div>
  );
}

function Bounce({ id, out, back, hit, tray, box, size, className }: {
  id: string; out: string; back: string; hit: [number, number]; tray: [number, number]; box: string; size: number; className: string;
}) {
  const s = size / 46;
  return (
    <svg viewBox={box} className={`h-auto w-full overflow-visible ${className}`}>
      <defs>
        <mask id={`fb-${id}`} maskUnits="userSpaceOnUse" x="-20" y="-40" width="1240" height="280">
          <path d={out} pathLength={1} className="flight-reveal bounce-out" stroke="#fff" strokeWidth="14" fill="none" />
        </mask>
      </defs>
      <path d={out} mask={`url(#fb-${id})`} className="flight-trail" strokeWidth={size / 18} strokeDasharray={`${size / 6} ${size / 4.4}`} strokeLinecap="round" fill="none" />
      <g className="bounce-knock" stroke="hsl(6 64% 48%)" strokeWidth={3 * s} strokeLinecap="round" style={v({ transformOrigin: `${hit[0]}px ${hit[1]}px` })}>
        {[-50, -15, 20, 55].map((a) => {
          const r = (a * Math.PI) / 180;
          return <path key={a} d={`M ${(hit[0] + Math.cos(r) * 8 * s).toFixed(1)} ${(hit[1] + Math.sin(r) * 8 * s).toFixed(1)} L ${(hit[0] + Math.cos(r) * 24 * s).toFixed(1)} ${(hit[1] + Math.sin(r) * 24 * s).toFixed(1)}`} />;
        })}
      </g>
      {/* The tray it lands in. */}
      <g transform={`translate(${tray[0]} ${tray[1]}) scale(${s})`}>
        <path d="M -46 -10 C -44 14, 44 14, 46 -10" fill="hsl(41 90% 58%)" stroke="#1B1714" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      <g className="flight-plane bounce-go" style={v({ "--path": `path("${out}")` })}><Plane size={size} /></g>
      <g className="flight-plane bounce-fall" style={v({ "--path": `path("${back}")` })}>
        <g className="bounce-spin"><Plane size={size} tone="stopped" /></g>
      </g>
      <g className="bounce-tag" transform={`translate(${tray[0] + 104 * s} ${tray[1] + 42 * s})`}><Tag text="caught" size={size} /></g>
    </svg>
  );
}
