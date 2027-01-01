"use client";

import { useEffect, useRef } from "react";

/**
 * Paper planes in the footer sheet: the picture of sending, played for fun.
 *
 * A few small cartoon planes (folded paper, an ink outline, a dashed trail)
 * drift through the night sheet once it scrolls into view. Now and then one
 * picks a letter of the wordmark, glides in and lands on top of it, sits for a
 * moment and takes off again. Tap or click a plane and it loops away; tap the
 * empty sheet and you throw a new one from there. On a desktop, planes swerve
 * round the pointer.
 *
 * It draws on one canvas under the footer's words and fades out behind each of
 * them, so links stay easy to read and tap (the canvas never takes the pointer; taps are read from the footer
 * and ignored when they land on a link or button). It runs only while the
 * footer is on screen, keeps to a handful of planes on a phone, and under
 * reduced motion draws one still picture: two planes resting on the letters
 * and one in flight with its trail.
 */

type Plane = {
  x: number;
  y: number;
  a: number; // heading, radians
  v: number; // speed, px per frame at 60fps
  s: number; // size, px
  seed: number;
  tone: 0 | 1; // 0 paper, 1 brass
  mode: "fly" | "approach" | "land" | "rest" | "loop";
  t: number; // time in the current mode, frames
  letter: number;
  trail: { x: number; y: number }[];
  spin: number; // loop progress
};

const TAU = Math.PI * 2;
const PAPER = ["#FBF6EC", "#E6DAC4"];
const BRASS = ["#F2B847", "#C98A1E"];
const INK = "rgba(20,16,40,0.85)";

function angleTo(a: number, target: number, k: number) {
  let d = ((target - a + Math.PI) % TAU) - Math.PI;
  if (d < -Math.PI) d += TAU;
  return a + d * k;
}

function drawPlane(ctx: CanvasRenderingContext2D, p: Plane, bob = 0) {
  const [paper, fold] = p.tone ? BRASS : PAPER;
  const s = p.s;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  ctx.rotate(p.a);
  // A loop squashes the plane as it rolls, which reads as a barrel roll.
  if (p.mode === "loop") ctx.scale(1, Math.cos(p.spin * TAU) * 0.85 + 0.15 * Math.sign(Math.cos(p.spin * TAU) || 1));
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1.6, s * 0.075);
  ctx.strokeStyle = INK;
  // Far wing (the fold underneath), then the near wing on top.
  ctx.beginPath();
  ctx.moveTo(s * 0.6, 0);
  ctx.lineTo(-s * 0.45, s * 0.42);
  ctx.lineTo(-s * 0.2, s * 0.05);
  ctx.closePath();
  ctx.fillStyle = fold;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(s * 0.6, 0);
  ctx.lineTo(-s * 0.5, -s * 0.38);
  ctx.lineTo(-s * 0.28, s * 0.02);
  ctx.lineTo(-s * 0.2, s * 0.05);
  ctx.closePath();
  ctx.fillStyle = paper;
  ctx.fill();
  ctx.stroke();
  // The crease.
  ctx.beginPath();
  ctx.moveTo(s * 0.6, 0);
  ctx.lineTo(-s * 0.28, s * 0.02);
  ctx.lineWidth = Math.max(0.8, s * 0.04);
  ctx.stroke();
  ctx.restore();
}

// Two short speed lines behind a plane that is looping or just thrown, the
// way a cartoon draws speed.
function drawSpeed(ctx: CanvasRenderingContext2D, p: Plane) {
  if (p.mode !== "loop" && p.v < 2) return;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.a);
  ctx.strokeStyle = "rgba(251,246,236,0.7)";
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1.2, p.s * 0.05);
  for (const [dy, len] of [[-0.28, 0.7], [0.3, 0.5]] as const) {
    ctx.beginPath();
    ctx.moveTo(-p.s * 0.7, p.s * dy);
    ctx.lineTo(-p.s * (0.7 + len), p.s * dy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrail(ctx: CanvasRenderingContext2D, p: Plane, room: (x: number, y: number, pad: number) => number) {
  if (p.trail.length < 2) return;
  ctx.save();
  ctx.setLineDash([p.s * 0.22, p.s * 0.3]);
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, p.s * 0.06);
  for (let i = 1; i < p.trail.length; i++) {
    const a = p.trail[i - 1];
    const b = p.trail[i];
    ctx.strokeStyle = `rgba(242,184,71,${((0.5 * i) / p.trail.length) * room(b.x, b.y, 2)})`;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function PaperPlanes() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const hover = window.matchMedia("(hover: hover)").matches;
    let W = 0;
    let H = 0;
    let dpr = 1;
    let planes: Plane[] = [];
    let raf = 0;
    let running = false;
    let last = 0;
    const pointer = { x: -1e4, y: -1e4 };

    const letters = () => Array.from(host.querySelectorAll<HTMLElement>(".footer-mark-letter"));
    // The top of a letter's ink, in canvas space. The glyph box carries line
    // height above the ink, so take a share of its height off the top.
    const perch = (i: number) => {
      const ls = letters();
      const el = ls[i];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      const ch = el.textContent ?? "";
      const tall = "tl".includes(ch);
      const dotted = ch === "i";
      const top = r.top - h.top + r.height * (tall ? 0.06 : dotted ? 0.3 : 0.3);
      return { x: r.left - h.left + r.width * 0.5, y: top, w: r.width };
    };

    const make = (x?: number, y?: number, a?: number): Plane => {
      const small = W < 640;
      const s = (small ? 26 : 32) + Math.random() * (small ? 12 : 18);
      return {
        x: x ?? Math.random() * W,
        y: y ?? Math.random() * H * 0.6,
        a: a ?? (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 0.6,
        v: 0.9 + Math.random() * 0.9,
        s,
        seed: Math.random() * 1000,
        tone: Math.random() < 0.22 ? 1 : 0,
        mode: "fly",
        t: Math.floor(Math.random() * 200),
        letter: -1,
        trail: [],
        spin: 0,
      };
    };

    // Where the words are. A plane and its trail thin out to nothing as they
    // come to one, as if passing behind it, so nothing is ever drawn through a
    // link or the headline. The letters are left out: landing there is the point.
    let words: { l: number; t: number; r: number; b: number }[] = [];
    const readWords = () => {
      const h = host.getBoundingClientRect();
      words = Array.from(host.querySelectorAll<HTMLElement>("a,button,h2,h2 ~ p,nav p,p")).flatMap((el) => {
        if (el.closest(".footer-mark")) return [];
        const r = el.getBoundingClientRect();
        return r.width ? [{ l: r.left - h.left, t: r.top - h.top, r: r.right - h.left, b: r.bottom - h.top }] : [];
      });
    };
    const room = (x: number, y: number, pad: number) => {
      let near = Infinity;
      for (const w of words) near = Math.min(near, Math.hypot(Math.max(w.l - x, 0, x - w.r), Math.max(w.t - y, 0, y - w.b)));
      return Math.max(0, Math.min(1, (near - pad) / 22));
    };

    const resize = () => {
      readWords();
      const r = host.getBoundingClientRect();
      W = r.width;
      H = r.height;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const want = W < 640 ? 5 : W < 1024 ? 7 : 9;
      const first = planes.length === 0;
      while (planes.length < want) planes.push(make());
      planes = planes.slice(0, want + 4);
      // The first plane heads for the last letter, where the stamp used to sit.
      if (first) {
        planes[0].letter = 7;
        planes[0].mode = "approach";
        planes[0].tone = 1;
        planes[0].x = W * 0.62;
        planes[0].y = H * 0.5;
        planes[0].a = 0.2;
      }
      (canvas as HTMLCanvasElement & { planes?: Plane[] }).planes = planes;
    };

    const still = () => {
      ctx.clearRect(0, 0, W, H);
      const pics: Plane[] = [];
      [1, 6].forEach((li, k) => {
        const pp = perch(li);
        if (!pp) return;
        const p = make(pp.x, pp.y, k ? Math.PI * 0.02 : -Math.PI * 0.03);
        p.s = W < 640 ? 22 : 30;
        p.y -= p.s * 0.28;
        p.tone = k ? 1 : 0;
        pics.push(p);
      });
      const f = make(W * 0.72, H * 0.42, -0.25);
      f.s = W < 640 ? 24 : 32;
      for (let i = 0; i < 26; i++) f.trail.push({ x: f.x - (26 - i) * 9, y: f.y + Math.sin(i / 4) * 14 + (26 - i) * 2.2 });
      pics.push(f);
      pics.forEach((p) => {
        drawTrail(ctx, p, room);
        drawPlane(ctx, p);
      });
    };

    const step = (k: number) => {
      const t = performance.now() / 1000;
      for (const p of planes) {
        p.t += k;
        if (p.mode === "fly") {
          // Wander: two slow sines per plane make a lazy, cartoon path.
          const wob = Math.sin(t * 0.7 + p.seed) * 0.012 + Math.sin(t * 1.9 + p.seed * 1.7) * 0.006;
          p.a += wob * k;
          // Keep a little lift so they don't sink into the links.
          if (p.y > H * 0.62) p.a = angleTo(p.a, -Math.PI / 2, 0.02 * k);
          // Swerve round the pointer.
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 120 * 120) p.a = angleTo(p.a, Math.atan2(dy, dx), 0.08 * k);
          // Now and then, go and land on a letter.
          if (p.t > 180 && Math.random() < 0.006 * k && planes.filter((q) => q.mode !== "fly").length < 3) {
            const taken = new Set(planes.map((q) => q.letter));
            const free = [0, 1, 2, 3, 4, 5, 6, 7].filter((i) => !taken.has(i));
            if (free.length) {
              p.letter = free[Math.floor(Math.random() * free.length)];
              p.mode = "approach";
              p.t = 0;
            }
          }
        } else if (p.mode === "approach" || p.mode === "land") {
          const pp = perch(p.letter);
          if (!pp) {
            p.mode = "fly";
            continue;
          }
          const ty = pp.y - p.s * 0.28;
          if (p.mode === "approach") {
            // Aim for a point up and to one side, then glide in level.
            const side = p.x < pp.x ? -1 : 1;
            const ax = pp.x + side * pp.w * 1.6;
            const ay = ty - 60;
            p.a = angleTo(p.a, Math.atan2(ay - p.y, ax - p.x), 0.06 * k);
            if (Math.hypot(ax - p.x, ay - p.y) < 30 || p.t > 600) {
              p.mode = "land";
              p.t = 0;
            }
          } else {
            const dx = pp.x - p.x;
            const dy = ty - p.y;
            const dist = Math.hypot(dx, dy);
            p.a = angleTo(p.a, Math.atan2(dy, dx), 0.12 * k);
            p.v = Math.max(0.35, Math.min(1.6, dist / 40));
            if (dist < 3) {
              p.x = pp.x;
              p.y = ty;
              p.a = dx >= 0 ? -0.04 : Math.PI + 0.04;
              p.mode = "rest";
              p.t = 0;
              p.trail = [];
            }
          }
        } else if (p.mode === "rest") {
          const pp = perch(p.letter);
          if (pp) {
            p.x = pp.x;
            p.y = pp.y - p.s * 0.28;
          }
          if (p.t > 240 + (p.seed % 1) * 240) takeOff(p);
          continue;
        } else if (p.mode === "loop") {
          p.spin += 0.025 * k;
          p.a -= 0.09 * k;
          if (p.spin >= 1) {
            p.mode = "fly";
            p.spin = 0;
            p.t = 0;
          }
        }
        if (p.mode !== "land") p.v += ((p.mode === "loop" ? 2.4 : 1.2) - p.v) * 0.02 * k;
        p.x += Math.cos(p.a) * p.v * k;
        p.y += Math.sin(p.a) * p.v * k;
        if (Math.round(p.t) % 3 === 0) {
          p.trail.push({ x: p.x - Math.cos(p.a) * p.s * 0.45, y: p.y - Math.sin(p.a) * p.s * 0.45 });
          if (p.trail.length > 22) p.trail.shift();
        }
        // Off one side, back in from the other at a fresh height.
        const m = 40;
        if (p.x < -m || p.x > W + m || p.y < -m || p.y > H + m) {
          const fromLeft = p.x > W + m || (p.x >= -m && Math.random() < 0.5);
          p.x = fromLeft ? -m + 2 : W + m - 2;
          p.y = 20 + Math.random() * H * 0.55;
          p.a = (fromLeft ? 0 : Math.PI) + (Math.random() - 0.5) * 0.5;
          p.trail = [];
          if (p.mode !== "fly") p.mode = "fly";
        }
      }
    };

    const takeOff = (p: Plane) => {
      p.mode = "loop";
      p.spin = 0;
      p.t = 0;
      p.letter = -1;
      p.a = p.a > Math.PI / 2 || p.a < -Math.PI / 2 ? Math.PI - 0.6 : -0.6;
      p.v = 2.2;
    };

    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      for (const p of planes) drawTrail(ctx, p, room);
      const t = performance.now() / 1000;
      for (const p of planes) {
        const a = p.mode === "rest" ? 1 : room(p.x, p.y, p.s * 0.55);
        if (!a) continue;
        ctx.globalAlpha = a;
        drawSpeed(ctx, p);
        drawPlane(ctx, p, p.mode === "rest" ? Math.sin(t * 3 + p.seed) * 0.8 : 0);
      }
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      if (!running) return;
      const k = last ? Math.min(3, (now - last) / 16.67) : 1;
      last = now;
      step(k);
      draw();
      raf = requestAnimationFrame(loop);
    };

    const start = () => {
      if (running || reduced) return;
      running = true;
      last = 0;
      // The words settle into place as the footer arrives.
      readWords();
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    const local = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onMove = (e: PointerEvent) => {
      const q = local(e);
      pointer.x = q.x;
      pointer.y = q.y;
    };
    const onLeave = () => {
      pointer.x = pointer.y = -1e4;
    };
    const onDown = (e: PointerEvent) => {
      if (reduced) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("a,button,input,select,textarea,label,[role=button]")) return;
      const q = local(e);
      const hit = planes.find((p) => Math.hypot(p.x - q.x, p.y - q.y) < Math.max(26, p.s));
      if (hit) {
        takeOff(hit);
        return;
      }
      // Throw a new one from the tap, towards the open sky.
      const n = make(q.x, q.y, (q.x < W / 2 ? 0 : Math.PI) + (q.x < W / 2 ? -0.5 : 0.5));
      n.v = 3;
      n.mode = "loop";
      n.spin = 0.5;
      planes.push(n);
      if (planes.length > 18) planes.splice(planes.findIndex((p) => p.mode === "fly"), 1);
      (canvas as HTMLCanvasElement & { planes?: Plane[] }).planes = planes;
    };

    resize();
    const ro = new ResizeObserver(() => {
      resize();
      if (reduced) still();
    });
    ro.observe(host);
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()), { rootMargin: "80px" });
    io.observe(host);
    if (reduced) {
      // Fonts change the letters' size; draw the still picture once they settle.
      document.fonts?.ready.then(still);
      still();
    }
    host.addEventListener("pointerdown", onDown);
    if (hover) {
      host.addEventListener("pointermove", onMove, { passive: true });
      host.addEventListener("pointerleave", onLeave);
    }
    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return <canvas ref={ref} data-planes="" aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ zIndex: 1 }} />;
}
