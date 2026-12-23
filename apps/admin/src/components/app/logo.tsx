/** Staff console. Same mark as the customer product, plus an "Internal" tag:
 *  staff should never be a glance away from knowing which console they are in. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" clipRule="evenodd" d="M6.3 4.5H17.7A2.8 2.8 0 0 1 20.5 7.3V16.7A2.8 2.8 0 0 1 17.7 19.5H6.3A2.8 2.8 0 0 1 3.5 16.7V7.3A2.8 2.8 0 0 1 6.3 4.5ZM4.9 6 12 11.9 19.1 6 19.1 4.5 4.9 4.5Z" />
    </svg>
  );
}

export function Logo({ tag = true }: { tag?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="grid size-8 place-items-center rounded-[0.7rem] bg-brass text-brass-ink shadow-[0_6px_18px_-8px_hsl(var(--brass)/0.9)]">
        <LogoMark className="size-[18px]" />
      </div>
      <span className="text-[1.0625rem] font-semibold tracking-tight">rootmail</span>
      {tag ? <span className="internal-tag">Internal</span> : null}
    </div>
  );
}
