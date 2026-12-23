"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import {
  AtSign,
  BarChart3,
  Building2,
  Contact,
  LayoutDashboard,
  LifeBuoy,
  Megaphone,
  Newspaper,
  Tag,
  Ticket,
  UserCog,
} from "lucide-react";
import { cn } from "@/lib/utils";

type Item = { href: string; label: string; icon: typeof Building2; exact?: boolean };
type Group = { label?: string; items: Item[] };

// Grouped by what staff are actually doing — customers, revenue, comms, insights,
// team — so the console reads as a product, not a flat list of ten links.
const groups: Group[] = [
  {
    // The two platform-wide reads live together at the top: the snapshot, then the depth.
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/analytics", label: "Analytics", icon: BarChart3 },
    ],
  },
  {
    label: "Customers",
    items: [
      { href: "/orgs", label: "Organizations", icon: Building2 },
      { href: "/leads", label: "Leads", icon: Contact },
      { href: "/support", label: "Support", icon: LifeBuoy },
    ],
  },
  {
    label: "Revenue",
    items: [
      { href: "/pricing", label: "Pricing", icon: Tag },
      { href: "/promotions", label: "Promotions", icon: Ticket },
    ],
  },
  {
    // Reaching customers, not administering them. "Our workspace" leads because
    // it is the door into the real product — the announcement composer here is
    // the narrow broadcast case, not the place to build our email.
    label: "Our email",
    items: [
      { href: "/our-workspace", label: "Our workspace", icon: AtSign },
      { href: "/announcements", label: "Announcements", icon: Megaphone },
    ],
  },
  {
    label: "Content",
    items: [{ href: "/content", label: "Content", icon: Newspaper }],
  },
  {
    label: "Team",
    items: [{ href: "/staff", label: "Staff", icon: UserCog }],
  },
];

const allItems = groups.flatMap((g) => g.items);

function useIsActive() {
  const pathname = usePathname();
  return (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The current-page pill glides from the row you left to the row you opened.
 * Clicking a row records where the pill was; the new pill starts there and
 * slides home (transform only, Web Animations, no library). Reduced motion:
 * it simply appears.
 */
const pillFrom = new Map<string, DOMRect>();
function rememberPill(id: string) {
  const el = document.querySelector<HTMLElement>(`[data-pill="${id}"]`);
  if (el) pillFrom.set(id, el.getBoundingClientRect());
}
function GlidePill({ id, axis = "y" }: { id: string; axis?: "x" | "y" }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const from = pillFrom.get(id);
    pillFrom.delete(id);
    if (!el || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = el.getBoundingClientRect();
    const d = axis === "y" ? from.top - to.top : from.left - to.left;
    if (Math.abs(d) < 1 || Math.abs(d) > 800) return;
    const scale = axis === "y" ? `scaleY(${from.height / to.height})` : `scaleX(${from.width / to.width})`;
    el.animate(
      [{ transform: `translate${axis.toUpperCase()}(${d}px) ${scale}`, transformOrigin: "0 0" }, { transform: "none", transformOrigin: "0 0" }],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [id, axis]);
  return <span ref={ref} aria-hidden="true" data-pill={id} className="nav-pill pointer-events-none absolute inset-0 rounded-xl" />;
}

export function Nav() {
  const isActive = useIsActive();
  return (
    <nav aria-label="Staff navigation" className="space-y-5">
      {groups.map((g, gi) => (
        <div key={g.label ?? gi} className="space-y-0.5">
          {g.label ? (
            <p className="px-3 pb-1.5 text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {g.label}
            </p>
          ) : null}
          {g.items.map((it) => {
            const active = isActive(it.href, it.exact);
            return (
              <Link
                key={it.href}
                href={it.href}
                onClick={() => rememberPill("rail")}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-interaction ease-interaction",
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:bg-foreground/[0.05] hover:text-foreground",
                )}
              >
                {active ? <GlidePill id="rail" /> : null}
                <span className="relative z-10 flex items-center gap-3">
                  <it.icon className={cn("size-4 shrink-0", active && "text-brass")} /> {it.label}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** Phones and small tablets: every page as a row of pills that scrolls sideways, the current one centred. */
export function MobileNav() {
  const isActive = useIsActive();
  const pathname = usePathname();
  const rail = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = rail.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && active) nav.scrollLeft = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.clientWidth) / 2;
  }, [pathname]);
  return (
    <nav
      ref={rail}
      aria-label="Staff navigation"
      className="mobile-rail pill-row console-nav relative min-w-0 px-3 py-2 md:hidden"
    >
      {allItems.map((it) => {
        const active = isActive(it.href, it.exact);
        return (
          <Link
            key={it.href}
            href={it.href}
            onClick={() => rememberPill("strip")}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors duration-interaction ease-interaction",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active ? <GlidePill id="strip" axis="x" /> : null}
            <span className="relative z-10 flex items-center gap-2">
              <it.icon className={cn("size-4", active && "text-brass")} /> {it.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
