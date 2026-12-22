"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Sparkles } from "lucide-react";

/**
 * The assistant sits beside Search in the top bar, not in the menu: it
 * answers questions about whatever page you're on, so it belongs to every
 * page rather than being one more place to go.
 */
export function AssistantButton() {
  const here = usePathname().startsWith("/assistant");
  return (
    <Link
      href="/assistant"
      aria-current={here ? "page" : undefined}
      aria-label="Ask the assistant"
      className="topbar-control topbar-assistant aria-[current=page]:border-brass-rule aria-[current=page]:bg-brass-tint"
    >
      <Sparkles aria-hidden="true" className="size-4 text-brass-text" />
      <span className="hidden xl:inline">Assistant</span>
    </Link>
  );
}
