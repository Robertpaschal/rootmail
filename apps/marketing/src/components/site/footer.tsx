import Link from "next/link";
import { ArrowUp, ArrowUpRight, Mail } from "lucide-react";
import { CtaButton } from "./cta-button";
import { Logo } from "./logo";
import { Aurora, ScrollFx, Wordmark } from "@rootmail/design";
import { ThemeToggle } from "./theme-toggle";

/**
 * The footer: a last call to action, a small map of the site, and the name
 * signed big.
 *
 * Three groups of links (product, company, legal), each one a page a reader
 * looks for after the argument rather than before it. Under them sits
 * `rootmail` as a giant solid silhouette cropped by the bottom of the page,
 * its letters a window onto warm light that follows the pointer
 * (footer-mark.tsx). The wordmark is `aria-hidden`; the name is also given as
 * text, so a screen reader hears it once.
 */
/**
 * The free allowance, as data rather than typed into a sentence.
 *
 * These are the shipping values — `FREE_TX_SENDS` (3,000) and the marketing
 * wing's free contact ceiling (500) in `packages/core/src/constants.ts`. They
 * are restated here rather than imported because this app is deliberately
 * standalone with no backend dependency (CLAUDE.md, "keeps the modular
 * boundary clean"), so this note is the pointer: **if the free allowance
 * changes, it changes there first and this file follows.**
 */
const FREE_SENDS_A_MONTH = "3,000";
const FREE_CONTACTS = "500";

const GROUPS = [
  {
    title: "Product",
    links: [
      { href: "/pricing", label: "Pricing" },
      { href: "/check", label: "Check a domain" },
      { href: "/changelog", label: "Changelog" },
      { href: "/docs", label: "Docs" },
    ],
  },
  {
    title: "Company",
    links: [
      { href: "/about", label: "About" },
      { href: "/blog", label: "Blog" },
      { href: "/careers", label: "Careers" },
      { href: "/contact", label: "Talk to us" },
    ],
  },
  {
    title: "Legal",
    links: [
      { href: "/legal/privacy", label: "Privacy" },
      { href: "/legal/terms", label: "Terms" },
      { href: "/legal/security", label: "Security" },
    ],
  },
];

const [PRODUCT, COMPANY, LEGAL] = GROUPS;

export function Footer() {
  return (
    <div className="px-3 pb-3 pt-3 sm:px-5 sm:pb-5">
      {/* The last sheet: a night-blue ground with light moving through it, no
          rules anywhere. Each width gets its own layout rather than one grid
          squeezed: a phone stacks big thumb-sized links, a tablet centres the
          close over three columns, a desktop sets the close beside the map. */}
      <footer className="cv-auto ground-ink ground-dusk relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
        <Aurora colors={["var(--brass)", "262 70% 62%", "205 75% 55%"]} alpha={0.42} size="70%" />

        <div className="container relative grid gap-14 pb-6 pt-16 md:pt-24 lg:grid-cols-12 lg:gap-10">
          {/* The close. */}
          <ScrollFx mode="enter" className="flex flex-col items-center text-center md:items-center lg:col-span-5 lg:items-start lg:text-left">
            <h2 className="sfx-step display-l max-w-[14ch] text-balance" style={{ ["--t" as string]: 0.1 }}>
              Send your first email <em>today.</em>
            </h2>
            <p className="sfx-step mt-8 flex flex-col items-center lg:items-start" style={{ ["--t" as string]: 0.3 }}>
              <span className="display-num block text-[clamp(4.5rem,16vw,8.5rem)] leading-[0.85] tracking-[-0.04em]">
                {FREE_SENDS_A_MONTH}
              </span>
              <span className="mt-3 text-xl font-medium">sends a month, free. {FREE_CONTACTS} contacts. No card.</span>
            </p>
            <div className="sfx-step mt-9 flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:items-center" style={{ ["--t" as string]: 0.5 }}>
              <CtaButton label="Start free" size="lg" arrow className="w-full sm:w-auto" />
              <Link
                href="/check"
                className="press inline-flex h-12 items-center justify-center gap-2 rounded-full bg-card/60 px-6 text-sm font-semibold backdrop-blur transition-colors duration-interaction hover:bg-card"
              >
                Check a domain <ArrowUpRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          </ScrollFx>

          {/* The map. Phones: two big columns, legal as a quiet row. */}
          <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 lg:col-span-7 lg:pl-10">
            {[PRODUCT, COMPANY].map((g) => (
              <nav key={g.title} aria-label={g.title} className="flex flex-col">
                <p className="mb-3 text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">{g.title}</p>
                {g.links.map((l) => (
                  <Link
                    key={l.href}
                    href={l.href}
                    className="group inline-flex min-h-11 items-center gap-2 text-[19px] font-semibold tracking-[-0.01em] transition-colors duration-interaction md:text-lg"
                  >
                    <span className="bg-[linear-gradient(currentColor,currentColor)] bg-[length:0%_2px] bg-left-bottom bg-no-repeat pb-0.5 transition-[background-size] duration-interaction group-hover:bg-[length:100%_2px]">
                      {l.label}
                    </span>
                    <ArrowUpRight className="size-4 -translate-x-1 text-brass-text opacity-0 transition-all duration-interaction group-hover:translate-x-0 group-hover:opacity-100" aria-hidden="true" />
                  </Link>
                ))}
              </nav>
            ))}
            <div className="col-span-2 flex flex-col gap-5 md:col-span-1">
              <nav aria-label={LEGAL.title} className="flex flex-wrap gap-x-5 gap-y-1 md:flex-col">
                <p className="mb-3 hidden text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted md:block">{LEGAL.title}</p>
                {LEGAL.links.map((l) => (
                  <Link key={l.href} href={l.href} className="inline-flex min-h-11 items-center text-[15px] text-ink-muted transition-colors duration-interaction hover:text-foreground md:text-lg md:font-semibold md:text-foreground">
                    {l.label}
                  </Link>
                ))}
              </nav>
              <div className="flex flex-wrap items-center gap-3">
                <a
                  href="mailto:hello@rootmail.io"
                  className="press inline-flex h-11 items-center gap-2 rounded-full bg-card/60 px-4 text-sm font-medium backdrop-blur transition-colors duration-interaction hover:bg-card"
                >
                  <Mail className="size-4 text-brass-text" aria-hidden="true" /> hello@rootmail.io
                </a>
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>

        <Wordmark />

        <div className="container relative flex items-center justify-between gap-3 pb-5 text-[13px] text-ink-muted">
          <p className="flex items-center gap-2">
            <Logo />
            <span>© {new Date().getFullYear()}</span>
          </p>
          <a
            href="#top"
            aria-label="Back to the top"
            className="press grid size-11 place-items-center rounded-full bg-card/60 text-foreground backdrop-blur transition-transform duration-interaction hover:-translate-y-0.5"
          >
            <ArrowUp className="size-4" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </div>
  );
}
