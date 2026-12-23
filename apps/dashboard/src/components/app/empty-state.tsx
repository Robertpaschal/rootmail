import type { ReactNode } from "react";
import { Line } from "@rootmail/design";

/**
 * What a surface says before it has anything to show.
 *
 * A warm card with two halves: the claim on the left (what this place does,
 * and the one step that fills it), and on the right a small picture of what
 * will arrive here, drawn as ghost rows behind the page's own icon. The
 * dotted line stays: this system already has a drawing for "nothing has
 * happened here yet" (docs/design/00-PHILOSOPHY.md §5.5), and it is the same
 * dotted segment the un-verified DNS record uses.
 *
 * The COPY rule matters more than any of that: a headline that names the
 * absence of a thing carries no information. "No templates yet" is not a
 * sentence. Every title here is a claim about what the thing does.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="relative isolate overflow-hidden rounded-3xl border border-border/70 bg-card p-6 shadow-e1 sm:p-8">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 -z-10 size-96 rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.16),transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 right-24 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,hsl(var(--lilac)),transparent)]"
      />
      <div className="grid items-center gap-8 xl:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="min-w-0">
          <Line
            stations={[
              { label: "not yet", state: "unknown" },
              { label: "not yet", state: "unknown" },
              { label: "not yet", state: "unknown" },
            ]}
            label="Nothing has been recorded here yet"
          />
          <h3 className="mt-4 max-w-xl text-2xl font-semibold leading-tight tracking-heading">{title}</h3>
          {description ? (
            <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">{description}</p>
          ) : null}
          {action ? <div className="mt-6">{action}</div> : null}
        </div>

        {/* The shape of what will land here. Decoration only. */}
        <div aria-hidden="true" className="relative hidden h-36 w-full max-w-sm sm:block xl:h-40 xl:max-w-none">
          {[
            { top: "0.5rem", rot: "-4deg", o: 0.55 },
            { top: "3.25rem", rot: "2deg", o: 0.8 },
            { top: "6rem", rot: "-1deg", o: 1 },
          ].map((row, i) => (
            <div
              key={i}
              className="absolute inset-x-2 flex items-center gap-3 rounded-2xl border border-dashed border-border bg-background/80 px-3 py-2.5 shadow-e1"
              style={{ top: row.top, transform: `rotate(${row.rot})`, opacity: row.o }}
            >
              <span className="size-2.5 rounded-full border border-dashed border-foreground/30" />
              <span className="h-2 flex-1 rounded-full bg-foreground/10" />
              <span className="h-2 w-8 rounded-full bg-foreground/10" />
            </div>
          ))}
          {icon ? (
            <span className="absolute -right-1 -top-3 grid size-14 rotate-6 place-items-center rounded-2xl bg-brass text-brass-ink shadow-e2 motion-safe:animate-float [&_svg]:size-6">
              {icon}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
