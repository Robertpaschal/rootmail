import { EMAILS_PER_BLOCK } from "@rootmail/core/pricing";
import { cn } from "@/lib/utils";

/**
 * Plans drawn as the things they are: emails as blocks that fill up, people as a
 * crowd that gathers. Both are pictures of the numbers beside them, so the
 * numbers stay in the text and the drawing is hidden from screen readers.
 */

/** One cell for each block, filled in order. Extra emails sit on top, hatched. */
export function EmailBlocks({ blocks, used, className }: { blocks: number; used: number; className?: string }) {
  const extra = Math.ceil(Math.max(0, used - blocks * EMAILS_PER_BLOCK) / EMAILS_PER_BLOCK);
  // Past a dozen they become one even field, twenty to a row, as on Choose your plan.
  const small = blocks + extra > 12;
  return (
    <div aria-hidden="true" className={cn(small ? "grid grid-cols-[repeat(20,minmax(0,1fr))] gap-[3px] sm:gap-1.5" : "flex gap-1.5", className)}>
      {Array.from({ length: blocks + extra }, (_, i) => {
        const over = i >= blocks;
        const fill = Math.max(0, Math.min(1, (used - i * EMAILS_PER_BLOCK) / EMAILS_PER_BLOCK));
        return (
          <span
            key={i}
            className={cn(
              "relative overflow-hidden bg-well",
              small ? "aspect-square rounded-[24%]" : "h-14 min-w-0 max-w-20 flex-1 rounded-xl",
              over && "bg-acted-tint",
            )}
          >
            <span
              className={cn("absolute inset-x-0 bottom-0 rounded-[inherit]", over ? "bg-acted" : "bg-brass")}
              // A sliver shows that sending has started, however small the share.
              style={{ height: fill > 0 ? `${Math.max(6, fill * 100)}%` : 0 }}
            />
          </span>
        );
      })}
    </div>
  );
}

const PERSON =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 28'%3E%3Ccircle cx='10' cy='8' r='5'/%3E%3Cpath d='M2 26c0-6 3.600-10 8-10s8 4 8 10z'/%3E%3C/svg%3E\")";

/** A row of people, coloured up to the share of the plan that is used. */
export function Crowd({ share, className }: { share: number; className?: string }) {
  const mask = { maskImage: PERSON, WebkitMaskImage: PERSON, maskRepeat: "repeat-x", WebkitMaskRepeat: "repeat-x", maskSize: "5% 100%", WebkitMaskSize: "5% 100%" };
  return (
    <div aria-hidden="true" className={cn("relative h-8 w-full bg-ink/15", className)} style={mask}>
      <span
        className="absolute inset-y-0 left-0 bg-brass transition-[width] duration-narrative"
        style={{ width: `${share > 0 ? Math.max(5, Math.min(100, share * 100)) : 0}%` }}
      />
    </div>
  );
}

/** A plain level. Amber near the end, red at it, as everywhere else. */
export function Level({ used, limit, className }: { used: number; limit: number; className?: string }) {
  const share = limit > 0 ? used / limit : 1;
  return (
    <div aria-hidden="true" className={cn("h-2 w-full overflow-hidden rounded-full bg-well", className)}>
      <div
        className={cn("h-full rounded-full", share >= 1 ? "bg-stopped" : share >= 0.8 ? "bg-acted" : "bg-brass")}
        style={{ width: `${used > 0 ? Math.max(2, Math.min(100, share * 100)) : 0}%` }}
      />
    </div>
  );
}
