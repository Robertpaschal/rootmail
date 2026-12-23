"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AtSign, Building2, LayoutDashboard, Newspaper, Tag, UserCog } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Where a staff page sits in the console, named the way the rail names it.
 * Each menu group has its own ground, so the colour of the sheet at the top
 * of a page tells you which part of the console you are in before the title
 * does, the way each homepage section takes its own colour.
 */
export type Ground = "brass" | "sky" | "sage" | "blush" | "lavender" | "linen";

const PLACES: { prefixes: string[]; label: string; icon: typeof Tag; tone: string; ground: Ground }[] = [
  { prefixes: ["/", "/analytics"], label: "Platform", icon: LayoutDashboard, tone: "tile-tone [--tile:44_96%_70%]", ground: "brass" },
  { prefixes: ["/orgs", "/leads", "/support", "/messages"], label: "Customers", icon: Building2, tone: "tile-tone [--tile:192_70%_82%]", ground: "sky" },
  { prefixes: ["/pricing", "/promotions"], label: "Revenue", icon: Tag, tone: "tile-tone [--tile:262_88%_87%]", ground: "sage" },
  { prefixes: ["/our-workspace", "/announcements"], label: "Our email", icon: AtSign, tone: "tile-tone [--tile:16_95%_83%]", ground: "blush" },
  { prefixes: ["/content"], label: "Content", icon: Newspaper, tone: "bg-foreground text-background", ground: "lavender" },
  { prefixes: ["/staff"], label: "Team", icon: UserCog, tone: "bg-card text-foreground", ground: "linen" },
];

export function placeFor(path: string) {
  return (
    PLACES.find((p) =>
      p.prefixes.some((x) => (x === "/" ? path === "/" : path === x || path.startsWith(`${x}/`))),
    ) ?? null
  );
}

export function PageKicker() {
  const place = placeFor(usePathname());
  if (!place) return null;
  return (
    <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      <span aria-hidden="true" className={cn("inline-flex size-7 items-center justify-center rounded-xl shadow-e1", place.tone)}>
        <place.icon className="size-3.5" />
      </span>
      {place.label}
    </p>
  );
}

/** The rounded colour sheet every staff page opens on. Light is painted, not animated. */
export function HeadSheet({ children, className }: { children: ReactNode; className?: string }) {
  const ground = placeFor(usePathname())?.ground ?? "linen";
  return (
    <div data-ground={ground} className={cn("head-sheet", className)}>
      {children}
    </div>
  );
}
