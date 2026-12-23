import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * What a list says before it has anything in it.
 *
 * The shape of what will arrive (three ghost rows, the first one dotted for
 * "nothing recorded yet") with the page's own icon on a brass tile, then a
 * claim about what the place does and the one step that fills it. The title
 * never names the absence of a thing: "No staff yet" is not a sentence.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ComponentType<{ className?: string }>;
  /** Says what the thing does. Never "No <thing> yet". */
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <div aria-hidden="true" className="relative mb-6 h-24 w-64 max-w-full">
        {[
          { top: "0rem", rot: "-3deg", o: 0.45 },
          { top: "1.9rem", rot: "1.5deg", o: 0.7 },
          { top: "3.8rem", rot: "-0.5deg", o: 1 },
        ].map((row, i) => (
          <div
            key={i}
            className="absolute inset-x-0 flex items-center gap-3 rounded-2xl border border-dashed border-foreground/15 bg-background/70 px-3 py-2 shadow-e1"
            style={{ top: row.top, transform: `rotate(${row.rot})`, opacity: row.o }}
          >
            <span className="size-2.5 shrink-0 rounded-full border border-dashed border-foreground/35" />
            <span className="h-2 flex-1 rounded-full bg-foreground/10" />
            <span className="h-2 w-8 rounded-full bg-foreground/10" />
          </div>
        ))}
        {Icon ? (
          <span className="absolute -right-3 -top-4 grid size-12 rotate-6 place-items-center rounded-2xl bg-brass text-brass-ink shadow-e2">
            <Icon className="size-5" />
          </span>
        ) : null}
      </div>
      <p className="text-lg font-semibold tracking-heading">{title}</p>
      {description ? (
        <p className="mx-auto mt-1.5 max-w-md text-base leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="pt-5">{action}</div> : null}
    </div>
  );
}
