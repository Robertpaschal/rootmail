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
  scene = "rows",
}: {
  scene?: Scene;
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

        {/* The shape of what will land here. Decoration only, and drawn for
            this page: a list, a chart, a request, a crowd, a flow or a
            stack of letters, so empty pages are not one picture repeated. */}
        <div aria-hidden="true" className="relative hidden h-36 w-full max-w-sm sm:block xl:h-40 xl:max-w-none">
          <SceneArt scene={scene} />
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

type Scene = "rows" | "chart" | "code" | "people" | "flow" | "letters";

const ghost = "border border-dashed border-border bg-background/80 shadow-e1";

function SceneArt({ scene }: { scene: Scene }) {
  if (scene === "chart") {
    const bars = [28, 46, 38, 64, 52, 78, 70];
    return (
      <div className={`absolute inset-x-2 bottom-1 top-4 flex items-end gap-2 rounded-2xl px-4 pb-4 pt-6 ${ghost}`}>
        {bars.map((h, i) => (
          <span
            key={i}
            className="flex-1 rounded-t-md border border-dashed border-foreground/20 bg-foreground/[0.06]"
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
    );
  }
  if (scene === "code") {
    return (
      <div className={`absolute inset-x-2 bottom-1 top-4 rounded-2xl px-4 py-4 font-mono text-[11px] leading-6 text-muted-foreground/70 ${ghost}`}>
        <p><span className="text-brass-text/80">POST</span> /v1/messages</p>
        <p className="flex items-center gap-2"><span className="h-2 w-10 rounded-full bg-foreground/10" /><span className="h-2 w-20 rounded-full bg-foreground/10" /></p>
        <p className="flex items-center gap-2"><span className="h-2 w-14 rounded-full bg-foreground/10" /><span className="h-2 w-12 rounded-full bg-foreground/10" /></p>
        <p className="flex items-center gap-2 pl-4"><span className="h-2 w-24 rounded-full bg-foreground/10" /></p>
      </div>
    );
  }
  if (scene === "people") {
    const dots = [
      { l: "8%", t: "38%", s: "3rem" },
      { l: "30%", t: "12%", s: "3.5rem" },
      { l: "34%", t: "56%", s: "2.75rem" },
      { l: "56%", t: "30%", s: "3.25rem" },
      { l: "74%", t: "60%", s: "2.5rem" },
    ];
    return (
      <>
        {dots.map((d, i) => (
          <span
            key={i}
            className={`absolute grid place-items-center rounded-full ${ghost}`}
            style={{ left: d.l, top: d.t, width: d.s, height: d.s }}
          >
            <span className="size-1/3 rounded-full bg-foreground/10" />
          </span>
        ))}
      </>
    );
  }
  if (scene === "flow") {
    return (
      <div className="absolute inset-x-2 inset-y-4 flex items-center">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex flex-1 items-center">
            <span className={`grid h-14 w-full place-items-center rounded-2xl ${ghost}`}>
              <span className="h-2 w-2/3 rounded-full bg-foreground/10" />
            </span>
            {i < 2 ? <span className="h-px w-4 shrink-0 border-t border-dashed border-foreground/30" /> : null}
          </div>
        ))}
      </div>
    );
  }
  if (scene === "letters") {
    return (
      <>
        {[
          { l: "6%", t: "22%", r: "-8deg", o: 0.55 },
          { l: "22%", t: "12%", r: "-2deg", o: 0.8 },
          { l: "40%", t: "18%", r: "5deg", o: 1 },
        ].map((e, i) => (
          <div
            key={i}
            className={`absolute h-24 w-40 overflow-hidden rounded-xl ${ghost}`}
            style={{ left: e.l, top: e.t, transform: `rotate(${e.r})`, opacity: e.o }}
          >
            <svg viewBox="0 0 160 96" className="absolute inset-0 size-full text-foreground/20" fill="none" stroke="currentColor" strokeDasharray="3 3">
              <path d="M2 2 L80 52 L158 2" />
            </svg>
          </div>
        ))}
      </>
    );
  }
  return (
    <>
      {[
        { top: "0.5rem", rot: "-4deg", o: 0.55 },
        { top: "3.25rem", rot: "2deg", o: 0.8 },
        { top: "6rem", rot: "-1deg", o: 1 },
      ].map((row, i) => (
        <div
          key={i}
          className={`absolute inset-x-2 flex items-center gap-3 rounded-2xl px-3 py-2.5 ${ghost}`}
          style={{ top: row.top, transform: `rotate(${row.rot})`, opacity: row.o }}
        >
          <span className="size-2.5 rounded-full border border-dashed border-foreground/30" />
          <span className="h-2 flex-1 rounded-full bg-foreground/10" />
          <span className="h-2 w-8 rounded-full bg-foreground/10" />
        </div>
      ))}
    </>
  );
}
