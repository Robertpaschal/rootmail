import { Fragment } from "react";

/** Renders an announcement the way `announcementEmail()` lays it out — greeting,
 * paragraphs, team sign-off, recipient footer — so staff see the actual email,
 * both while composing and in the archive. */
export function AnnouncementPreview({ body }: { body: string }) {
  const paragraphs = body.trim().length ? body.trim().split(/\n{2,}/) : [];
  return (
    <div className="email-sheet">
      <p className="mb-5 flex items-center gap-2 text-[15px] font-semibold tracking-tight">
        <span aria-hidden className="grid size-6 place-items-center rounded-md bg-[hsl(41_88%_54%)] text-[hsl(30_60%_8%)]">
          <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor"><path fillRule="evenodd" clipRule="evenodd" d="M6.3 4.5H17.7A2.8 2.8 0 0 1 20.5 7.3V16.7A2.8 2.8 0 0 1 17.7 19.5H6.3A2.8 2.8 0 0 1 3.5 16.7V7.3A2.8 2.8 0 0 1 6.3 4.5ZM4.9 6 12 11.9 19.1 6 19.1 4.5 4.9 4.5Z" /></svg>
        </span>
        rootmail
      </p>
      <p>
        Hi <span className="rounded-md bg-[hsl(44_92%_90%)] px-1.5 py-0.5 font-mono text-[12px]">first name</span>,
      </p>
      {paragraphs.length === 0 ? (
        <p className="mt-3 text-[hsl(30_5%_37%)]">Your message appears here as you write.</p>
      ) : (
        paragraphs.map((p, i) => (
          <p key={i} className="mt-3">
            {p.split("\n").map((line, j, arr) => (
              <Fragment key={j}>
                {line}
                {j < arr.length - 1 ? <br /> : null}
              </Fragment>
            ))}
          </p>
        ))
      )}
      <p className="mt-5 text-[13px] text-[hsl(30_5%_37%)]">The rootmail team</p>
      <p className="mt-6 border-t border-[hsl(36_14%_88%)] pt-4 text-xs text-[hsl(30_5%_37%)]">
        You&apos;re receiving this because you own a rootmail account. ·{" "}
        <span className="underline">Unsubscribe from announcements</span>
      </p>
    </div>
  );
}
