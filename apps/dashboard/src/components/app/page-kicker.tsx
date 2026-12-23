"use client";

import { usePathname } from "next/navigation";
import { BarChart3, Code2, House, Inbox, Send, Settings2, Users } from "lucide-react";

/**
 * The small label above a page title that names which part of the menu you
 * are in (Send, People, Results...). It matches the sidebar groups word for
 * word, so the page and the menu always agree about where you are.
 */
export type Ground = "brass" | "blush" | "sky" | "sage" | "linen" | "lavender";

const PLACES: { prefixes: string[]; label: string; icon: typeof Send; tone: string; ground: Ground }[] = [
  { prefixes: ["/overview"], label: "Home", icon: House, tone: "tile-tone [--tile:44_96%_70%]", ground: "brass" },
  { prefixes: ["/inbox"], label: "Inbox", icon: Inbox, tone: "tile-tone [--tile:16_95%_83%]", ground: "blush" },
  { prefixes: ["/messages", "/campaigns", "/sequences", "/templates"], label: "Send", icon: Send, tone: "tile-tone [--tile:16_95%_83%]", ground: "blush" },
  { prefixes: ["/contacts", "/lists"], label: "People", icon: Users, tone: "tile-tone [--tile:192_70%_82%]", ground: "sky" },
  { prefixes: ["/analytics", "/deliverability", "/compliance", "/activity"], label: "Results", icon: BarChart3, tone: "tile-tone [--tile:262_88%_87%]", ground: "sage" },
  { prefixes: ["/billing", "/members", "/sub-tenants", "/settings"], label: "Workspace", icon: Settings2, tone: "bg-card text-foreground", ground: "linen" },
  { prefixes: ["/api-keys", "/webhooks", "/docs", "/testing"], label: "Developers", icon: Code2, tone: "bg-foreground text-background", ground: "lavender" },
];

export function placeFor(path: string) {
  return PLACES.find((p) => p.prefixes.some((x) => path === x || path.startsWith(`${x}/`))) ?? null;
}

export function PageKicker() {
  const place = placeFor(usePathname());
  if (!place) return null;
  return (
    <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      <span aria-hidden="true" className={`inline-flex size-7 items-center justify-center rounded-xl shadow-e1 ${place.tone}`}>
        <place.icon className="size-3.5" />
      </span>
      {place.label}
    </p>
  );
}
