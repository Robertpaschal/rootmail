"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { placeFor } from "./page-kicker";

/**
 * The top of every dashboard page: a rounded colour sheet in the page's own
 * ground, the way each homepage section takes its own colour. The ground
 * follows the menu group (Home warm brass, Inbox and Send peach, People sky,
 * Results sage, Workspace linen, Developers lavender), so colour tells you
 * where you are before the title does. Light is painted, not animated, so a
 * phone pays nothing for it; cards and controls on it stand off the sheet.
 */
export function HeadSheet({ children, className, light }: { children: ReactNode; className?: string; light?: ReactNode }) {
  const ground = placeFor(usePathname())?.ground ?? "linen";
  return (
    <div data-ground={ground} className={cn("head-sheet ui-content-enter", className)}>
      {light}
      {children}
    </div>
  );
}
