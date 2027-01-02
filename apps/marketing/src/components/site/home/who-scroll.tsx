"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BadList } from "./bad-list";
import { Plane } from "./plane";
import {
  Bell,
  BookOpen,
  Building2,
  CalendarDays,
  Check,
  Code2,
  Package,
  Receipt,
  School,
  ShoppingBag,
  Tag,
  Terminal,
  Trophy,
  Truck,
  type LucideIcon,
} from "lucide-react";

/**
 * Who it's for, told as a journey you scroll through sideways.
 *
 * On a wide screen the section pins and four scenes slide past from right to
 * left as you scroll down, the background changing with each: a shop's warm
 * counter, the customers a software company or agency
 * sends for, a builder's terminal, a school's noticeboard. Each scene shows the first
 * emails that sender would send and what they'd set up. Icons in each scene
 * drift at their own speed (parallax).
 *
 * On phones, and under reduced motion, it is a row you swipe, snapping one
 * scene at a time, with no script driving it. Only transforms move. The
 * senders and subjects are made up; every capability named is in the product.
 */
type Scene = {
  id: string;
  who: string;
  line: string;
  Icon: LucideIcon;
  /** Scene colours: background, text, card. */
  bg: string;
  fg: string;
  sub: string;
  card: string;
  /** Background props that drift. */
  props: { Icon?: LucideIcon; text?: string; x: string; y: string; depth: number; size: string; rot: string }[];
  mail: { from: string; subject: string }[];
  mailTitle?: string;
  setup: string[];
};

const SCENES: Scene[] = [
  {
    id: "shop",
    who: "Shops and brands",
    line: "Announce the drop, and let your site send its own order emails.",
    Icon: ShoppingBag,
    bg: "bg-[hsl(41_90%_60%)]",
    fg: "text-[hsl(30_40%_10%)]",
    sub: "text-[hsl(30_40%_10%/0.75)]",
    card: "bg-[hsl(40_33%_98%)] text-[hsl(30_10%_10%)]",
    props: [
      { Icon: ShoppingBag, x: "32%", y: "9%", depth: 60, size: "size-20", rot: "-rotate-12" },
      { Icon: Tag, x: "78%", y: "8%", depth: 120, size: "size-16", rot: "rotate-12" },
      { Icon: Truck, x: "70%", y: "79%", depth: 90, size: "size-24", rot: "-rotate-6" },
      { Icon: Receipt, x: "4%", y: "86%", depth: 140, size: "size-14", rot: "rotate-6" },
      { Icon: Package, x: "46%", y: "84%", depth: 40, size: "size-12", rot: "rotate-3" },
    ],
    mail: [
      { from: "orders@yourshop.com", subject: "Order confirmed" },
      { from: "orders@yourshop.com", subject: "Your parcel is out" },
      { from: "hello@yourshop.com", subject: "The winter drop is live" },
    ],
    setup: ["Your own address, like orders@yourshop.com", "Order emails sent by your site through the API", "A newsletter to everyone who has bought"],
  },
  {
    id: "others",
    who: "Software and agencies that send for their customers",
    line: "Every customer gets a record, a domain and a stop of their own.",
    Icon: Building2,
    bg: "bg-[hsl(262_72%_86%)]",
    fg: "text-[hsl(262_40%_14%)]",
    sub: "text-[hsl(262_40%_14%/0.78)]",
    card: "bg-[hsl(262_60%_95%)] text-[hsl(30_10%_10%)]",
    props: [
      { text: "sunsetvillas.com", x: "5%", y: "6%", depth: 70, size: "text-base", rot: "-rotate-3" },
      { Icon: Building2, x: "80%", y: "4%", depth: 120, size: "size-14", rot: "rotate-6" },
      { text: "northlakegym.com", x: "66%", y: "92%", depth: 90, size: "text-base", rot: "-rotate-2" },
      { text: "harbourclinic.com", x: "5%", y: "92%", depth: 140, size: "text-base", rot: "rotate-2" },
    ],
    mail: [],
    mailTitle: "Your customers today",
    setup: ["Add a customer and their domain with one call, or by hand", "Each goes through your provider or our setup, you choose", "Hand a customer their whole record when you part"],
  },
  {
    id: "builder",
    who: "People building products",
    line: "One API key and a POST. Give it an id and a retry never sends twice.",
    Icon: Terminal,
    bg: "bg-[hsl(222_20%_12%)]",
    fg: "text-[hsl(40_33%_96%)]",
    sub: "text-[hsl(220_15%_80%/0.85)]",
    card: "bg-[hsl(222_16%_17%)] text-[hsl(40_33%_96%)] ring-1 ring-white/10",
    props: [
      { text: "$ curl -X POST https://api.rootmail.io/v1/messages", x: "4.7%", y: "4%", depth: 60, size: "text-sm", rot: "" },
      { text: "202 Accepted  ·  status: queued", x: "4.7%", y: "9%", depth: 60, size: "text-sm", rot: "" },
      { text: "Idempotency-Key: signup-8f21c4", x: "58%", y: "82%", depth: 120, size: "text-sm", rot: "" },
      { Icon: Terminal, x: "82%", y: "10%", depth: 140, size: "size-16", rot: "-rotate-6" },
      { Icon: Code2, x: "48%", y: "83%", depth: 90, size: "size-16", rot: "rotate-6" },
    ],
    mail: [
      { from: "hi@yourapp.dev", subject: "Confirm your email" },
      { from: "hi@yourapp.dev", subject: "Your sign-in code" },
      { from: "hi@yourapp.dev", subject: "You have a reply" },
    ],
    setup: ["One API key and a POST to send", "Give a request an id and a retry never sends twice", "Templates you can still edit in the dashboard"],
  },
  {
    id: "school",
    who: "Schools, clubs and small teams",
    line: "The term dates, the fixture change, the email every parent has to get.",
    Icon: School,
    bg: "bg-[hsl(14_80%_62%)]",
    fg: "text-[hsl(14_50%_10%)]",
    sub: "text-[hsl(14_55%_9%/0.88)]",
    card: "bg-[hsl(40_33%_98%)] text-[hsl(30_10%_10%)]",
    props: [
      { Icon: CalendarDays, x: "32%", y: "7%", depth: 70, size: "size-20", rot: "-rotate-12" },
      { Icon: Trophy, x: "80%", y: "10%", depth: 120, size: "size-16", rot: "rotate-12" },
      { Icon: BookOpen, x: "72%", y: "80%", depth: 90, size: "size-20", rot: "-rotate-6" },
      { Icon: Bell, x: "5%", y: "86%", depth: 140, size: "size-14", rot: "rotate-6" },
    ],
    mail: [
      { from: "office@stmarys.school", subject: "Term starts on Monday" },
      { from: "coach@riversidefc.org", subject: "Your match has moved" },
      { from: "office@stmarys.school", subject: "Parents' evening" },
    ],
    setup: ["A list for each class or team", "Replies from parents in one shared inbox", "Unsubscribes handled for you"],
  },
];

export function WhoScroll() {
  const section = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    // Every screen size gets the sideways journey, phones included; only
    // reduced motion falls back to a swipe row.
    const mq = window.matchMedia("(prefers-reduced-motion: no-preference)");
    const sec = section.current;
    const tr = track.current;
    if (!sec || !tr) return;
    let frame = 0;
    let last = "";
    const update = () => {
      frame = 0;
      const r = sec.getBoundingClientRect();
      const total = sec.offsetHeight - window.innerHeight;
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, total)));
      const distance = tr.scrollWidth - window.innerWidth + (window.innerWidth < 640 ? 32 : 64);
      const x = (-p * distance).toFixed(1);
      if (x === last) return;
      last = x;
      tr.style.transform = `translate3d(${x}px,0,0)`;
      pose(tr, p);
      setActive(Math.min(SCENES.length - 1, Math.round(p * (SCENES.length - 1))));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const apply = () => {
      setPinned(mq.matches);
      last = "";
      if (mq.matches) {
        window.addEventListener("scroll", onScroll, { passive: true });
        window.addEventListener("resize", onScroll, { passive: true });
        update();
      } else {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onScroll);
        tr.style.transform = "";
        for (const el of tr.querySelectorAll<HTMLElement>("[data-card], [data-mail]")) {
          el.style.transform = el.style.opacity = "";
        }
      }
    };
    apply();
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  // The drifting props mount with the pinned stage, so place them the moment
  // they exist rather than on the next scroll.
  useLayoutEffect(() => {
    const sec = section.current;
    if (!pinned || !sec || !track.current) return;
    const total = sec.offsetHeight - window.innerHeight;
    pose(track.current, Math.min(1, Math.max(0, -sec.getBoundingClientRect().top / Math.max(1, total))));
  }, [pinned]);

  return (
    <div
      ref={section}
      className="relative"
      data-who={pinned ? "" : undefined}
      style={pinned ? { height: `${SCENES.length * 80}vh` } : undefined}
    >
      <div className={pinned ? "who-stage sticky top-[calc(var(--beta-notice-h,0px)+4rem)] flex h-[calc(100svh-var(--beta-notice-h,0px)-4rem)] flex-col justify-center overflow-hidden" : ""}>
        {/* The backdrop takes on each sender's colour as their card arrives. */}
        {pinned ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
            {SCENES.map((s, i) => (
              <div
                key={s.id}
                className={`absolute inset-0 ${s.bg} transition-opacity duration-700 ease-narrative [mask-image:radial-gradient(80%_70%_at_50%_55%,black,transparent)]`}
                style={{ opacity: i === active ? 0.3 : 0 }}
              />
            ))}
          </div>
        ) : null}
        <div className="container">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="who-head max-w-2xl">
              <h2 className="display-l text-balance">
                If somebody is waiting on your email, <em>it fits.</em>
              </h2>
              <p className={`lead mt-4 text-ink-muted ${pinned ? "max-sm:hidden" : ""}`}>Four very different senders, each with a record of their own.</p>
            </div>
            {/* Where you are in the journey. */}
            <ol aria-hidden="true" className={pinned ? "who-dots flex gap-1.5" : "hidden"}>
              {SCENES.map((s, i) => (
                <li
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all duration-narrative ease-narrative ${i === active ? "w-10 bg-foreground" : "w-4 bg-foreground/20"}`}
                />
              ))}
            </ol>
          </div>
        </div>

        <div
          ref={track}
          className={
            pinned
              ? "who-track mt-6 flex gap-4 pl-4 will-change-transform sm:mt-10 sm:gap-6 sm:pl-[max(1.5rem,calc((100vw-72rem)/2))]"
              : "mt-10 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 [scrollbar-width:none] sm:px-6"
          }
        >
          {SCENES.map((s) => (
            <SceneCard key={s.id} s={s} pinned={pinned} />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Where every moving part of the stage is at progress `p`. The card in the
 * middle is full size and level; the ones arriving and leaving are smaller,
 * tipped and dimmer, a card's three emails light up one after another as it
 * reaches the centre, and its background props drift at their own depth.
 *
 * Written straight onto the parts that move. Handing `p` down as a CSS
 * variable restyled every element in the section (366 of them) on every
 * frame, which is what made this stretch of the page heavy to scroll.
 */
function pose(track: HTMLElement, p: number) {
  const at = p * (SCENES.length - 1);
  track.querySelectorAll<HTMLElement>("[data-card]").forEach((card, i) => {
    const d = at - i;
    const away = Math.min(1, Math.abs(d));
    card.style.transform = `scale(${(1 - away * 0.09).toFixed(4)}) rotate(${(d * -2.5).toFixed(3)}deg)`;
    card.style.opacity = (1 - away * 0.4).toFixed(3);
    card.querySelectorAll<HTMLElement>("[data-mail]").forEach((mail, j) => {
      const s = Math.min(1, Math.max(0, 1.5 - away * 2.2 - j * 0.22));
      mail.style.opacity = s.toFixed(3);
      mail.style.transform = `scale(${(0.97 + s * 0.03).toFixed(4)})`;
    });
    card.querySelectorAll<HTMLElement>("[data-depth]").forEach((prop) => {
      prop.style.transform = `translate3d(${(d * -Number(prop.dataset.depth)).toFixed(1)}px,0,0)`;
    });
  });
}

function SceneCard({ s, pinned }: { s: Scene; pinned: boolean }) {
  return (
    <article
      data-card=""
      className={`who-card ${s.bg} ${s.fg} relative isolate flex w-[84vw] shrink-0 snap-center overflow-hidden rounded-[2rem] p-5 shadow-e3 sm:w-[34rem] sm:p-8 lg:h-[var(--card-h,34rem)] lg:w-[min(64rem,78vw)] lg:rounded-[2.5rem] lg:p-12`}
    >
      {/* Drifting props: each moves at its own rate as the section scrolls. */}
      {/* Phones skip the drifting props entirely: they are decoration, and a
          swipe row has no scroll position for them to follow. */}
      {pinned ? (
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        {s.props.map((p, j) => (
          <span
            key={j}
            data-depth={p.depth}
            // Below the two-column width the words run the full card, so only the icon in the
            // top right corner has room; the rest would sit behind them.
            className={`absolute ${parseInt(p.y) > 60 && parseInt(p.x) < 55 ? "who-low " : ""}${p.rot} opacity-25 ${p.Icon && parseInt(p.x) > 75 && parseInt(p.y) < 20 ? "max-lg:!top-5" : "max-lg:hidden"}`}
            style={{ left: p.x, top: p.y }}
          >
            {p.Icon ? (
              <p.Icon className={`${p.size} max-lg:size-12`} strokeWidth={1.4} />
            ) : (
              <span className={`${p.size} whitespace-nowrap font-mono font-semibold`}>{p.text}</span>
            )}
          </span>
        ))}
        {/* One plane crosses each scene as it passes, faster than everything else. */}
        <svg data-depth="420" viewBox="-30 -30 60 60" className="absolute right-[46%] top-[9%] size-14 overflow-visible max-lg:hidden"><g transform="rotate(-14)"><Plane tone={s.id === "shop" ? "paper" : "brass"} /></g></svg>
      </div>
      ) : null}

      <div className="grid w-full grid-cols-[minmax(0,1fr)] items-center gap-5 sm:gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12">
        <div>
          <span className="who-icon grid size-12 place-items-center rounded-2xl sm:size-14 tint-current-10 ring-1 ring-current/15">
            <s.Icon className="size-7" aria-hidden="true" />
          </span>
          <h3 className="mt-4 text-2xl font-semibold sm:mt-6 sm:text-3xl leading-tight tracking-heading lg:text-4xl">{s.who}</h3>
          <p className={`mt-3 text-base leading-relaxed sm:text-lg ${s.sub}`}>{s.line}</p>
          <ul className={`who-setup mt-4 sm:mt-6 [&>li+li]:mt-2 sm:[&>li+li]:mt-2.5 ${pinned && s.id === "others" ? "max-sm:hidden" : ""}`}>
            {s.setup.map((x) => (
              <li key={x} className="flex items-start gap-2.5 text-[15px]">
                <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className={`${s.card} rounded-3xl p-4 shadow-e2 sm:p-5`}>
          <p className="px-1 text-sm font-semibold">{s.mailTitle ?? "Your first three emails"}</p>
          {s.id === "others" ? <div className="tile-tone !bg-transparent !shadow-none" style={{ "--tile": "262 60% 95%" } as React.CSSProperties}><BadList /></div> : null}
          <ul className={s.mail.length ? "mt-3 space-y-2" : "hidden"}>
            {s.mail.map((m) => (
              <li key={m.subject} data-mail="" className="who-mail flex items-center gap-3 rounded-2xl tint-current-4 px-3 py-3 ring-1 ring-current/10">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[hsl(41_90%_58%)] text-[hsl(30_60%_8%)]">
                  <s.Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{m.subject}</span>
                  <span className="block truncate font-mono text-xs opacity-70">{m.from}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}
