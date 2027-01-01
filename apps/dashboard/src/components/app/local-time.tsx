"use client";

import { useSyncExternalStore } from "react";
import { relativeTime } from "@/lib/format";

const never = () => () => {};

/**
 * False on the server and for the first browser render, true from then on.
 * Anything that depends on the reader's clock, zone or language waits for it:
 * the two sides would otherwise disagree, and React keeps the server's words.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}

/**
 * A moment, in the reader's own zone and language. The server can only guess
 * (it runs in UTC), so its text stands for the first paint and the new key
 * makes React draw the reader's over it.
 */
function Moment({ iso, text }: { iso: string; text: string }) {
  const hydrated = useHydrated();
  return (
    <time key={hydrated ? "reader" : "server"} dateTime={iso} suppressHydrationWarning>
      {text}
    </time>
  );
}

export function LocalTime({
  iso,
  mode = "datetime",
}: {
  iso: string | null | undefined;
  mode?: "datetime" | "date" | "time" | "day";
}) {
  const d = iso ? new Date(iso) : null;
  if (!iso || !d || Number.isNaN(d.getTime())) return <>—</>;
  const text =
    mode === "date"
      ? d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
      : mode === "day"
        ? d.toLocaleDateString(undefined, { month: "short", day: "numeric" })
        : mode === "time"
          ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
          : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return <Moment iso={iso} text={text} />;
}

/** "5m ago", counted from the reader's clock. */
export function RelativeTime({ iso }: { iso: string | null | undefined }) {
  if (!iso) return <>—</>;
  return <Moment iso={iso} text={relativeTime(iso)} />;
}
