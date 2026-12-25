"use client";

import { useEffect } from "react";
import { Line } from "@rootmail/design";
import { Button, buttonVariants } from "@/components/ui/button";

// Route-group error boundary — catches anything a page throws that isn't handled
// inline, so the shell never white-screens.
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface for debugging; production logging hooks in here later.
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 px-2 text-center">
      <div>
        <h2 className="text-[1.6rem] font-semibold tracking-[-0.025em]">This page didn&apos;t load</h2>
        <p className="mt-2 max-w-sm text-[15px] text-muted-foreground">Nothing you did caused it. Try again, or head back to Home.</p>
      </div>
      <div className="w-full max-w-md overflow-x-auto rounded-[1.5rem] bg-card p-5 shadow-e2">
        <Line
          scale="page"
          stations={[
            { label: "You asked", state: "witnessed" },
            { label: "We started", state: "witnessed" },
            { label: "Page", state: "stopped", reason: "error while loading" },
          ]}
        />
      </div>
      <div className="flex gap-2">
        <Button onClick={reset}>Try again</Button>
        <a href="/overview" className={buttonVariants({ variant: "outline" })}>
          Go to Home
        </a>
      </div>
    </div>
  );
}
