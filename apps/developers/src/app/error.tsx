"use client";

import Link from "next/link";
import { LostPage } from "@/components/site/lost-page";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// A page that broke while it was being drawn. Stands alone, since the shell
// may be what broke.
export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
      <LostPage
        code="500"
        title={<>This page broke <em className="block">on our side.</em></>}
        body="Nothing you did caused it. Try again, and if it keeps happening, tell us."
        stations={[
          { label: "GET", state: "witnessed" },
          { label: "Rendering", state: "witnessed" },
          { label: "Page", state: "stopped", reason: "500 · error while drawing" },
        ]}
      >
        <button type="button" onClick={reset} className={cn(buttonVariants({ size: "lg" }))}>
          Try again
        </button>
        <Link href="/docs" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          All docs
        </Link>
      </LostPage>
    </main>
  );
}
