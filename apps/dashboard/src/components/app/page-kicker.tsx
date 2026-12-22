"use client";

import { usePathname } from "next/navigation";
import { BarChart3, Code2, House, Inbox, Send, Settings2, Users } from "lucide-react";

/**
 * The small label above a page title that names which part of the menu you
 * are in (Send, People, Results...). It matches the sidebar groups word for
 * word, so the page and the menu always agree about where you are.
 */
const PLACES: { prefixes: string[]; label: string; icon: typeof Send; tone: string }[] = [
  { prefixes: ["/overview"], label: "Home", icon: House, tone: "bg-brass-tint text-brass-text" },
  { prefixes: ["/inbox"], label: "Inbox", icon: Inbox, tone: "bg-brass-tint text-brass-text" },
  { prefixes: ["/messages", "/campaigns", "/sequences", "/templates"], label: "Send", icon: Send, tone: "bg-brass-tint text-brass-text" },
  { prefixes: ["/contacts", "/lists"], label: "People", icon: Users, tone: "bg-lilac text-foreground ring-1 ring-lilac-rule" },
  { prefixes: ["/analytics", "/deliverability", "/compliance", "/activity"], label: "Results", icon: BarChart3, tone: "bg-lilac text-foreground ring-1 ring-lilac-rule" },
  { prefixes: ["/billing", "/members", "/sub-tenants", "/settings"], label: "Workspace", icon: Settings2, tone: "bg-foreground/[0.06] text-foreground" },
  { prefixes: ["/api-keys", "/webhooks", "/docs", "/testing"], label: "Developers", icon: Code2, tone: "bg-foreground/[0.06] text-foreground" },
];

export function PageKicker() {
  const path = usePathname();
  const place = PLACES.find((p) => p.prefixes.some((x) => path === x || path.startsWith(`${x}/`)));
  if (!place) return null;
  return (
    <p className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      <span aria-hidden="true" className={`inline-flex size-6 items-center justify-center rounded-lg ${place.tone}`}>
        <place.icon className="size-3.5" />
      </span>
      {place.label}
    </p>
  );
}
