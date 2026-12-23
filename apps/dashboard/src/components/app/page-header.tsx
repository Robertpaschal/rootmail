import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { PageKicker } from "./page-kicker";
import { HeadSheet } from "./head-sheet";

export function PageHeader({
  title,
  description,
  actions,
  backHref,
  backLabel,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  backHref?: string;
  backLabel?: string;
}) {
  return (
    <HeadSheet className="mb-6 flex flex-col gap-5 md:mb-8 lg:flex-row lg:items-end lg:justify-between">
      <div className="relative min-w-0">
        {backHref ? (
          <Link
            href={backHref}
            className="mb-2 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronLeft className="size-4" /> {backLabel ?? "Back"}
          </Link>
        ) : (
          <PageKicker />
        )}
        <h1 className="break-words text-[2.125rem] font-semibold leading-[1.08] tracking-[-0.03em] md:text-[2.5rem]">{title}</h1>
        {description ? <p className="mt-3 max-w-prose text-base leading-relaxed text-muted-foreground md:text-[1.0625rem]">{description}</p> : null}
      </div>
      {actions ? <div className="relative flex flex-wrap items-center gap-2 lg:shrink-0">{actions}</div> : null}
    </HeadSheet>
  );
}
