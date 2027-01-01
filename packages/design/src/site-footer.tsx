import type { ComponentType, ReactNode } from "react";
import { Aurora } from "./aurora";
import { PaperPlanes } from "./paper-planes";
import { ScrollFx } from "./scroll-fx";
import { Wordmark } from "./wordmark";

/**
 * The last sheet every Rootmail site ends on, shared so the sites can't drift:
 * a night-blue ground with light moving through it, a close (headline, the
 * free allowance, two actions), a small map of the site, the wordmark, and a
 * quiet bottom row under it, with paper planes flying through the sheet and
 * landing on the letters (paper-planes.tsx). That bottom row is what keeps the wordmark off
 * the sheet's rounded corners. Only the words and links differ per site.
 *
 * Each width gets its own layout: a phone stacks big thumb-sized links, a
 * tablet centres the close over the map, a desktop sets the close beside it.
 */
export type FooterLink = { href: string; label: string; external?: boolean };
export type FooterGroup = { title: string; links: FooterLink[] };

type LinkLike = ComponentType<{ href: string; className?: string; children?: ReactNode; "aria-label"?: string }>;

const Arrow = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 17 17 7M8 7h9v9" />
  </svg>
);
const Up = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);
const MailIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </svg>
);

export function SiteFooter({
  title,
  figure,
  figureLine,
  actions,
  groups,
  legal,
  email = "hello@rootmail.io",
  themeToggle,
  logo,
  linkAs: LinkAs,
}: {
  /** The close's headline, with its one accent phrase in <em>. */
  title: ReactNode;
  /** The big number under it, as a string from the catalog ("3,000"). */
  figure?: string;
  figureLine?: ReactNode;
  /** The two pills under the close. */
  actions: ReactNode;
  /** Two groups of big links. */
  groups: [FooterGroup, FooterGroup];
  legal: FooterLink[];
  email?: string;
  themeToggle?: ReactNode;
  logo?: ReactNode;
  /** The site's internal link component (next/link). */
  linkAs: LinkLike;
}) {
  const L = ({ l, className, children }: { l: FooterLink; className: string; children: ReactNode }) =>
    l.external || l.href.startsWith("http") ? (
      <a href={l.href} className={className}>
        {children}
      </a>
    ) : (
      <LinkAs href={l.href} className={className}>
        {children}
      </LinkAs>
    );
  return (
    <div className="px-3 pb-3 pt-3 sm:px-5 sm:pb-5">
      <footer className="cv-auto ground-ink ground-dusk relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
        <Aurora colors={["var(--brass)", "262 70% 62%", "205 75% 55%"]} alpha={0.42} size="70%" />
        <PaperPlanes />

        <div className="container relative grid gap-14 pb-6 pt-16 md:pt-24 lg:grid-cols-12 lg:gap-10" style={{ zIndex: 2 }}>
          <ScrollFx mode="enter" className="flex flex-col items-center text-center lg:col-span-5 lg:items-start lg:text-left">
            <h2 className="sfx-step display-l max-w-[14ch] text-balance" style={{ ["--t" as string]: 0.1 }}>
              {title}
            </h2>
            {figure ? (
              <p className="sfx-step mt-8 flex flex-col items-center lg:items-start" style={{ ["--t" as string]: 0.3 }}>
                <span className="display-num block text-[clamp(4.5rem,16vw,8.5rem)] leading-[0.85] tracking-[-0.04em]">
                  {figure}
                </span>
                {figureLine ? <span className="mt-3 text-balance text-xl font-medium">{figureLine}</span> : null}
              </p>
            ) : null}
            <div className="sfx-step mt-9 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center" style={{ ["--t" as string]: 0.5 }}>
              {actions}
            </div>
          </ScrollFx>

          <div className="grid grid-cols-2 gap-x-4 gap-y-10 sm:gap-x-6 md:grid-cols-[1fr_1fr_auto] lg:col-span-7 xl:pl-10">
            {groups.map((g) => (
              <nav key={g.title} aria-label={g.title} className="flex flex-col">
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">{g.title}</p>
                {g.links.map((l) => (
                  <L
                    key={l.href}
                    l={l}
                    className="group inline-flex min-h-11 items-center gap-2 whitespace-nowrap text-[17px] font-semibold tracking-[-0.01em] transition-colors duration-interaction md:text-lg"
                  >
                    <span className="bg-[linear-gradient(currentColor,currentColor)] bg-[length:0%_2px] bg-left-bottom bg-no-repeat pb-0.5 transition-[background-size] duration-interaction group-hover:bg-[length:100%_2px]">
                      {l.label}
                    </span>
                    <Arrow className="size-4 -translate-x-1 text-brass-text opacity-0 transition-all duration-interaction group-hover:translate-x-0 group-hover:opacity-100" />
                  </L>
                ))}
              </nav>
            ))}
            <div className="col-span-2 flex flex-col gap-5 md:col-span-1">
              <nav aria-label="Legal" className="flex flex-wrap gap-x-5 gap-y-1 md:flex-col">
                <p className="mb-3 hidden text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted md:block">Legal</p>
                {legal.map((l) => (
                  <L
                    key={l.href}
                    l={l}
                    className="inline-flex min-h-11 items-center text-[15px] text-ink-muted transition-colors duration-interaction hover:text-foreground md:text-lg md:font-semibold md:text-foreground"
                  >
                    {l.label}
                  </L>
                ))}
              </nav>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href={`mailto:${email}`}
                  className="press inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-card/60 px-4 text-sm font-medium transition-colors duration-interaction hover:bg-card"
                >
                  <MailIcon className="size-4 text-brass-text" /> {email}
                </a>
                {themeToggle}
              </div>
            </div>
          </div>
        </div>

        <Wordmark />

        <div className="container relative flex items-center justify-between gap-3 pb-5 text-[13px] text-ink-muted" style={{ zIndex: 2 }}>
          <p className="flex items-center gap-2">
            {logo}
            <span>© {new Date().getFullYear()}</span>
          </p>
          <a
            href="#top"
            aria-label="Back to the top"
            className="press grid size-11 place-items-center rounded-full bg-card/60 text-foreground transition-transform duration-interaction hover:-translate-y-0.5"
          >
            <Up className="size-4" />
          </a>
        </div>
      </footer>
    </div>
  );
}
