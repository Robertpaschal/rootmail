"use client";

import Link from "next/link";
import { LostPage } from "@/components/site/lost-page";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// A page that broke while it was being drawn. The nav and footer may be what
// broke, so this stands alone.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
      <LostPage
        code="500"
        title={<>This page broke <em className="block">on our side.</em></>}
        body="Nothing you did caused it. Try again, and if it keeps happening, tell us and we'll fix it."
        stations={[
          { label: "You asked", state: "witnessed" },
          { label: "We started", state: "witnessed" },
          { label: "Page", state: "stopped", reason: "error · while drawing it" },
        ]}
      >
        <button type="button" onClick={reset} className={cn(buttonVariants({ size: "lg" }))}>
          Try again
        </button>
        <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          Go home
        </Link>
      </LostPage>
    </main>
  );
}
