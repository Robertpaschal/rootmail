"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { Plane } from "./plane";

/**
 * The first screen in flight. Mail takes off from the Rootmail pill, each plane
 * named for whoever is carrying it, and the brass one is an answer coming home.
 * That is the whole idea of the product in the margin of its headline: anyone
 * can carry it, and it all leaves from and returns to the same place.
 *
 * Every plane is a small layer moved by the browser's compositor (Web
 * Animations on `transform`), so it costs the page nothing while you scroll or
 * press. The server draws them in mid-air where they will be when they start,
 * and with reduced motion they stay there. They fly behind the words.
 */
type Point = [number, number];
type Route = {
  /** Start, then cubic curves: two handles and an end each. */
  from: Point;
  curves: [Point, Point, Point][];
  tag?: string;
  tone?: "paper" | "brass";
  /** The name rides behind the plane rather than under it, where there's little sky. */
  beside?: boolean;
  above?: boolean;
  /** Mostly right to left, so it is drawn the other way up. */
  back?: boolean;
  /** Seconds for one turn, air and rest, and how far into it the page opens.
   *  Equal turns keep neighbours as far apart as they start. */
  turn: number;
  at: number;
};
/** The part of a turn spent in the air. */
const AIR = 0.86;

const WIDE: Route[] = [
  {
    from: [690, 96],
    curves: [[[560, 20], [330, 84], [205, -44]], [[100, -150], [40, -330], [130, -392]], [[214, -440], [236, -284], [136, -262]], [[10, -236], [-60, -420], [-110, -520]]],
    tag: "Mailgun", back: true, turn: 15, at: 0.36,
  },
  {
    from: [752, 92],
    curves: [[[900, -10], [1120, 62], [1240, -70]], [[1330, -170], [1424, -300], [1338, -342]], [[1262, -376], [1246, -246], [1346, -232]], [[1420, -220], [1480, -400], [1560, -480]]],
    tag: "Amazon SES", turn: 15, at: 0.24,
  },
  { from: [756, 96], curves: [[[880, 14], [1060, 34], [1230, 4]], [[1380, -24], [1480, -40], [1570, -92]]], tag: "your own server", above: true, turn: 15, at: 0.9 },
  { from: [-120, -40], curves: [[[60, -110], [180, 40], [380, 22]], [[540, 6], [650, 20], [708, 84]]], tag: "a reply", above: true, tone: "brass", turn: 15, at: 0.34 },
];
/** A tablet's margins are too narrow beside the words, so they loop beside the buttons. */
const TABLET: Route[] = [
  { from: [392, 52], curves: [[[300, 10], [160, 50], [120, -30]], [[92, -104], [190, -126], [172, -62]], [[152, 0], [40, -40], [-50, -124]]], tag: "Mailgun", back: true, turn: 14, at: 0.3 },
  { from: [430, 52], curves: [[[500, -10], [610, 0], [692, -50]], [[740, -116], [642, -150], [654, -86]], [[668, -40], [780, -70], [880, -160]]], tag: "Amazon SES", turn: 14, at: 0.3 },
  { from: [900, 0], curves: [[[760, 28], [600, 22], [452, 54]]], tone: "brass", back: true, turn: 14, at: 0.12 },
];
const PHONE: Route[] = [
  { from: [176, 112], curves: [[[120, 60], [58, 96], [46, 40]], [[36, -14], [112, -34], [112, 10]], [[112, 52], [20, 40], [-40, -14]]], tag: "Mailgun", back: true, turn: 12, at: 0.34 },
  { from: [216, 112], curves: [[[232, 40], [262, 6], [306, -6]], [[346, -18], [390, -30], [440, -50]]], tag: "Amazon SES", turn: 12, at: 0.24 },
  { from: [440, 70], curves: [[[372, 44], [316, 52], [222, 106]]], tone: "brass", back: true, turn: 12, at: 0.1 },
];
/** The strip of sky above the headline, on the widths with no room beside it. */
const PHONE_TOP: Route[] = [
  { from: [-50, 18], curves: [[[60, 30], [150, -4], [226, 12]], [[300, 26], [360, 12], [440, 2]]], tag: "your own server", beside: true, turn: 14, at: 0.3 },
];
const TABLET_TOP: Route[] = [
  { from: [-60, 26], curves: [[[140, 44], [330, -6], [480, 14]], [[620, 32], [760, 12], [900, -10]]], tag: "your own server", beside: true, turn: 15, at: 0.34 },
];

const along = (r: Route) => {
  let p0 = r.from;
  const pts: Point[] = [p0];
  for (const [a, b, c] of r.curves) {
    for (let i = 1; i <= 28; i++) {
      const t = i / 28;
      const u = 1 - t;
      const k = (n: 0 | 1) => u * u * u * p0[n] + 3 * u * u * t * a[n] + 3 * u * t * t * b[n] + t * t * t * c[n];
      pts.push([k(0), k(1)]);
    }
    p0 = c;
  }
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, len };
};

/** Where the plane is at `f` of its flight, and which way it points. */
function pose({ pts, len }: ReturnType<typeof along>, f: number) {
  const d = Math.min(1, Math.max(0, f)) * len[len.length - 1];
  let i = len.findIndex((l) => l >= d);
  if (i < 1) i = 1;
  const t = (d - len[i - 1]) / Math.max(0.001, len[i] - len[i - 1]);
  const [a, b] = [pts[i - 1], pts[i]];
  return { x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, deg: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI };
}
const seen = (f: number) => Math.max(0, Math.min(1, f * 14, (1 - f) * 10));
const n = (v: number) => Number(v.toFixed(2));

function Squadron({ routes, width, size, className }: { routes: Route[]; width: number; size: number; className: string }) {
  const box = useRef<HTMLDivElement>(null);
  const place = (v: number) => `${((v / width) * 100).toFixed(3)}cqw`;

  useEffect(() => {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !el.offsetParent) return;
    const running: Animation[] = [];
    // After the page has settled, so it never competes with the first paint.
    const start = window.setTimeout(() => {
      el.querySelectorAll<HTMLElement>("[data-plane]").forEach((plane, i) => {
        const r = routes[i];
        const path = along(r);
        const steps = 64;
        let turn = 0;
        let last: number | null = null;
        const move: Keyframe[] = [];
        const lean: Keyframe[] = [];
        for (let s = 0; s <= steps; s++) {
          const f = s / steps;
          const p = pose(path, f);
          if (last !== null) turn += Math.round((last - p.deg) / 360) * 360 - turn;
          const deg = p.deg + turn;
          last = deg;
          move.push({ offset: f * AIR, transform: `translate3d(${place(p.x)}, ${place(p.y)}, 0)`, opacity: n(seen(f)) });
          lean.push({ offset: f * AIR, transform: `rotate(${n(deg)}deg)` });
        }
        move.push({ ...move[steps], offset: 1 });
        lean.push({ ...lean[steps], offset: 1 });
        const timing = { duration: r.turn * 1000, iterations: Infinity, delay: -r.at * r.turn * 1000 };
        running.push(plane.animate(move, timing), plane.querySelector<HTMLElement>("[data-lean]")!.animate(lean, timing));
      });
    }, 350);
    // Nothing moves that nobody can see.
    const io = new IntersectionObserver(([e]) => running.forEach((a) => (e.isIntersecting ? a.play() : a.pause())));
    io.observe(el);
    return () => {
      window.clearTimeout(start);
      io.disconnect();
      running.forEach((a) => a.cancel());
    };
  }, [routes, width]);

  return (
    <div ref={box} aria-hidden="true" className={`pointer-events-none absolute inset-x-0 -z-10 [container-type:inline-size] ${className}`}>
      <svg viewBox={`0 0 ${width} 100`} className="absolute inset-x-0 top-0 h-auto w-full overflow-visible">
        {routes.map((r, i) => (
          <path
            key={i}
            d={`M ${r.from.join(" ")} ${r.curves.map((c) => `C ${c.map((p) => p.join(" ")).join(", ")}`).join(" ")}`}
            className="stroke-brass-text/35"
            strokeWidth={size / 22}
            strokeDasharray={`${size / 7} ${size / 4.5}`}
            strokeLinecap="round"
            fill="none"
          />
        ))}
      </svg>
      {routes.map((r, i) => {
        const f = r.at / AIR;
        const p = pose(along(r), f);
        return (
          <div
            key={i}
            data-plane
            className="absolute left-0 top-0 will-change-transform"
            style={{ transform: `translate3d(${place(p.x)}, ${place(p.y)}, 0)`, opacity: f > 1 ? 0 : n(seen(f)) } as CSSProperties}
          >
            <div data-lean className="absolute left-0 top-0" style={{ transform: `rotate(${n(p.deg)}deg)` }}>
              <svg viewBox="-30 -30 60 60" width={size * 1.5} height={size * 1.5} className="absolute -translate-x-1/2 -translate-y-1/2 overflow-visible">
                <g transform={r.back ? "scale(1 -1)" : undefined}>
                  <Plane tone={r.tone} size={40} />
                </g>
              </svg>
            </div>
            {r.tag ? (
              <span
                className={`absolute ${r.beside ? "right-0 -translate-y-1/2" : "left-0 -translate-x-1/2"} whitespace-nowrap rounded-full px-2.5 py-1 font-mono text-[10px] font-semibold leading-none md:text-xs md:leading-none ${r.tone === "brass" ? "bg-brass text-brass-ink" : "bg-[#1B1714] text-[#FBF6EC] dark:bg-[#FBF6EC] dark:text-[#1B1714]"}`}
                style={r.beside ? { top: 0, marginRight: size * 0.75 } : { top: size * (r.above ? -1.05 : 0.62) }}
              >
                {r.tag}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** In the ribbon's own box, so they take off from the pill at every width. */
export function HeroPlanes() {
  return (
    <>
      <Squadron routes={WIDE} width={1440} size={46} className="top-0 mx-auto hidden max-w-[90rem] lg:block" />
      <Squadron routes={TABLET} width={820} size={38} className="top-0 hidden md:block lg:hidden" />
      <Squadron routes={PHONE} width={390} size={32} className="top-0 md:hidden" />
    </>
  );
}

/** On a phone and a tablet the air above the headline is its own sky. */
export function PhoneSky() {
  return (
    <>
      <Squadron routes={PHONE_TOP} width={390} size={32} className="-top-12 md:hidden" />
      <Squadron routes={TABLET_TOP} width={820} size={38} className="-top-14 hidden md:block lg:hidden" />
    </>
  );
}
