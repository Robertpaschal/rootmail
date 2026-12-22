"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, LayoutDashboard } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { dashboardUrl, readSignedInHint } from "@/lib/links";
import { useSignupHref } from "@/lib/use-beta-status";
import { cn } from "@/lib/utils";

type Variant = "default" | "secondary" | "outline" | "ghost" | "link";
type Size = "default" | "sm" | "lg" | "icon";

export interface CtaButtonProps {
  /** The label shown to a signed-OUT visitor (e.g. "Start free — no card"). */
  label: string;
  /** Where a signed-out visitor goes. Defaults to the signup door the API reports. */
  href?: string;
  /** Label once the visitor is known to be signed in. */
  signedInLabel?: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  /** Show a trailing arrow in the signed-out state (matches the old markup). */
  arrow?: boolean;
}

/**
 * A primary call-to-action that is aware of the signed-in state. Signed-out it
 * keeps its marketing label and points at signup; once the cross-subdomain
 * `rm_signed_in` hint is present it becomes a straight "Go to dashboard" link —
 * so we never show "Start free" to someone who already has an account.
 *
 * Client-side by design: reading the hint on mount keeps every marketing page
 * statically renderable (same approach as the navbar). The first paint matches
 * SSR (signed-out) and swaps after hydration for signed-in visitors.
 */
export function CtaButton({
  label,
  href,
  signedInLabel = "Go to dashboard",
  variant,
  size,
  className,
  arrow = false,
}: CtaButtonProps) {
  const [signedIn, setSignedIn] = useState(false);
  const signupHref = useSignupHref();
  useEffect(() => setSignedIn(readSignedInHint()), []);

  if (signedIn) {
    return (
      <Link href={dashboardUrl} className={cn(buttonVariants({ variant, size }), className)}>
        <LayoutDashboard className="size-4" /> {signedInLabel}
      </Link>
    );
  }

  return (
    <Link href={href ?? signupHref} className={cn(buttonVariants({ variant, size }), "group", className)}>
      {label}
      {arrow && (
        // §14: the arrow sits in its own small disc and nudges right on hover.
        <span className="-mr-2 inline-flex size-7 items-center justify-center rounded-full bg-primary-foreground/15 transition-transform duration-interaction ease-interaction group-hover:translate-x-0.5">
          <ArrowRight className="size-4" />
        </span>
      )}
    </Link>
  );
}
