"use client";

import type { CSSProperties } from "react";
import { Toaster as Sonner } from "sonner";

/** App-wide toast host. Mounted once in the root layout; call `toast()` from
 * "sonner" anywhere in a client component. It wears the product's own card, in
 * both themes, and only its icon says good or bad: green belongs to mail. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-right"
      closeButton
      offset={{ bottom: "6rem", right: "1.5rem" }}
      toastOptions={{
        duration: 4000,
        classNames: {
          toast: "!font-sans !text-sm !shadow-e3",
          success: "[&_[data-icon]]:text-brass-text",
          error: "[&_[data-icon]]:text-stopped",
        },
      }}
      style={
        {
          "--normal-bg": "hsl(var(--popover))",
          "--normal-text": "hsl(var(--popover-foreground))",
          "--normal-border": "hsl(var(--border))",
          "--border-radius": "1rem",
        } as CSSProperties
      }
    />
  );
}
