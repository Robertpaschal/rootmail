"use client";

import { Line } from "@rootmail/design";
import { Button } from "@/components/ui/button";

// Staff see the error's own words: they are the ones who have to act on it.
export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-5 px-2 text-center">
      <div>
        <h2 className="text-[1.6rem] font-semibold tracking-[-0.025em]">This page didn&apos;t load</h2>
        <p className="mt-2 max-w-md break-words text-[15px] text-muted-foreground">{error.message}</p>
      </div>
      <div className="w-full max-w-md rounded-[1.5rem] bg-card p-5 shadow-e2">
        <Line
          scale="page"
          fluid
          stations={[
            { label: "You asked", state: "witnessed" },
            { label: "We started", state: "witnessed" },
            { label: "Page", state: "stopped", reason: "error while loading" },
          ]}
        />
      </div>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
