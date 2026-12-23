import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { HeadSheet, PageKicker } from "./place";

/**
 * The top of every staff page: a rounded sheet in its menu group's ground,
 * the group named above the title, then the title, the facts that identify
 * the record, one plain sentence, and the page's actions on the right.
 */
export function PageHeader({
  title,
  description,
  actions,
  back,
  badges,
  meta,
  lead,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** The list this record belongs to. */
  back?: { href: string; label: string };
  /** State and kind chips that sit beside the title. */
  badges?: ReactNode;
  /** Ids and timestamps, set in mono under the title. */
  meta?: ReactNode;
  /** A mark before the title, such as an initial. */
  lead?: ReactNode;
  /** Anything that belongs on the sheet under the header, such as stat tiles. */
  children?: ReactNode;
}) {
  return (
    <HeadSheet>
      {back ? (
        <Link
          href={back.href}
          className="mb-4 inline-flex min-h-9 items-center gap-1.5 rounded-full bg-card/70 px-3 text-sm font-medium text-muted-foreground shadow-e1 transition-colors duration-interaction ease-interaction hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden /> {back.label}
        </Link>
      ) : (
        <PageKicker />
      )}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          {lead}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className="break-words text-[2rem] font-semibold leading-[1.1] tracking-tight sm:text-[2.125rem]">{title}</h1>
              {badges}
            </div>
            {meta ? <div className="mt-2 break-all font-mono text-xs text-muted-foreground">{meta}</div> : null}
            {description ? (
              <p className="mt-2 max-w-prose text-base leading-relaxed text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </HeadSheet>
  );
}
