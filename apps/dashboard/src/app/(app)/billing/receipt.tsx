import type { ReactNode } from "react";
import { type BillLine, formatUsd } from "@rootmail/core/pricing";
import { cn } from "@/lib/utils";

/** The bill, drawn as the slip of paper it is. The torn edge is the only ornament. */
export function Receipt({
  title,
  lines,
  cents,
  interval,
  empty,
  children,
  className,
}: {
  title: ReactNode;
  lines: BillLine[];
  cents: number;
  interval: "month" | "year";
  /** Said when there is nothing to pay. */
  empty: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("receipt drop-shadow-sm", className)}>
      <div className="receipt-paper rounded-t-3xl bg-paper-raised px-6 pb-9 pt-6 dark:bg-card">
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="mt-1 text-[2.75rem] font-semibold leading-none tracking-[-0.04em] tabular-nums">
          {formatUsd(cents)}
          <span className="ml-1 text-base font-normal tracking-normal text-muted-foreground">a {interval}</span>
        </p>
        {lines.length ? (
          <ul className="mt-6 space-y-3">
            {lines.map((l) => (
              <li key={l.id} className="flex items-baseline justify-between gap-4 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{l.label}</span>{" "}
                  <span className="text-muted-foreground">{l.detail}</span>
                </span>
                <span className="shrink-0 font-medium tabular-nums">{formatUsd(l.cents)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 text-sm text-muted-foreground">{empty}</p>
        )}
        {children ? <div className="mt-6">{children}</div> : null}
      </div>
    </div>
  );
}
