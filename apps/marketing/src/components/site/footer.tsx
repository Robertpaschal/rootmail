import Link from "next/link";
import { ArrowUp, Mail } from "lucide-react";
import { CtaButton } from "./cta-button";
import { FooterMark } from "./footer-mark";
import { Logo } from "./logo";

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

export function Footer() {
  return (
    <footer className="cv-auto relative mt-6 overflow-hidden border-t border-rule bg-paper">
      {/* The way out, repeated. Somebody who has read to the bottom has read
          the argument; making them scroll back up to act on it is the one
          navigation failure a footer can actually cause. Measured on the
          references the owner pointed at: the CTA pair recurs near the end of
          the page, not only in the header. */}
      <div className="container relative z-10 flex flex-col items-center border-b border-rule py-20 text-center md:py-28">
        {/* The owner, on the old line: *"'Send one and watch the whole line' —
            what does that even mean? Is that a sensible sentence?"* It was
            house shorthand for the rendering law, which is not a sentence a
            stranger who has just met us can parse. This one asks for the
            smallest possible first step, which is what a close is for. */}
        <h2 className="display-l max-w-[16ch] text-balance">Send your first email <em>today.</em></h2>

        {/* THE FIGURE IS THE STATEMENT — the treatment the owner pointed at:
            *"can we have the footer of the main marketing site have this kind
            of bold, centred [treatment] like you see in the developer site …
            we can improve the font size, the volume and all, the same way we
            have for the developer side, how it is very big and centred and
            very direct and engaging. Free for 3,000 sends and 500 contacts, no
            card — put it big and centred."*

            It was a `display-m` line and a 15px sentence at `py-14`. The
            allowance was the most persuasive thing in the band and it was set
            in the smallest type in it. `00-PHILOSOPHY.md` §10.1 withdrew "mono
            marks every recorded value" for exactly this failure — the most
            important number on a page ending up the least legible thing on it
            — and the correction is the display face AT SIZE. Presence comes
            from size and tightness, never from weight or a new colour: brass
            stays on the single button below, so the loudest thing in the band
            and the thing we want pressed are not competing. */}
        <p className="mt-10 flex flex-col items-center">
          <span className="display-num figure-rise block text-[clamp(4.5rem,14vw,9rem)] leading-[0.85] tracking-[-0.03em]">
            {FREE_SENDS_A_MONTH}
          </span>
          <span className="display-m mt-3 font-sans font-medium">sends a month, free</span>
        </p>

        {/* The other half of the owner's sentence, and no more than that.
            The contact figure is the marketing wing's meter and the send
            figure is the transactional wing's, so between them these two
            numbers ARE the free plan — which is why neither is dropped to tidy
            the band, and why nothing else is added to it. A draft of this line
            read "No card, and nothing expires": true of a free tier, and still
            a claim nobody asked for. The owner's own words are "no card". */}
        <p className="mt-5 max-w-[42ch] text-balance text-[15px] text-ink-muted">
          And {FREE_CONTACTS} contacts. No card.
        </p>

        {/* ONE control that reads as a button. The second route out is a text
            link — the same rule the developer close follows, and the reason a
            close with two large outlined buttons never feels like an arrival. */}
        <CtaButton label="Start free" size="lg" arrow className="mt-9" />
        <Link
          href="/check"
          className="mt-4 inline-flex min-h-11 items-center text-sm text-ink-muted underline-offset-4 transition-colors duration-interaction ease-interaction hover:text-foreground hover:underline"
        >
          Check a domain first
        </Link>
      </div>

      <div className="container relative z-10 grid gap-10 py-14 md:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]">
        <div className="flex flex-col items-start gap-4">
          <Logo />
          <p className="max-w-[26ch] text-[15px] leading-relaxed text-ink-muted">
            One place for every email your business sends, and for everything that happens after.
          </p>
          <a
            href="mailto:hello@rootmail.io"
            className="press inline-flex items-center gap-2 rounded-full border border-rule bg-card px-4 py-2 text-sm font-medium transition-colors duration-interaction hover:border-ink/30"
          >
            <Mail className="size-4 text-brass-text" aria-hidden="true" /> hello@rootmail.io
          </a>
        </div>
        {GROUPS.map((g) => (
          <nav key={g.title} aria-label={g.title} className="flex flex-col">
            <p className="mb-2 text-sm font-semibold">{g.title}</p>
            {g.links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="group inline-flex min-h-10 items-center gap-1.5 text-[14px] text-ink-muted transition-colors duration-interaction ease-interaction hover:text-foreground"
              >
                <span className="h-px w-0 bg-brass transition-all duration-interaction group-hover:w-3" aria-hidden="true" />
                {l.label}
              </Link>
            ))}
          </nav>
        ))}
      </div>

      <div className="container relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-rule py-5 text-[13px] text-ink-muted">
        <p>© {new Date().getFullYear()} Rootmail</p>
        <a href="#top" className="group inline-flex min-h-10 items-center gap-1.5 hover:text-foreground">
          Back to the top
          <ArrowUp className="size-3.5 transition-transform duration-interaction group-hover:-translate-y-0.5" aria-hidden="true" />
        </a>
      </div>

      <span className="sr-only">rootmail</span>
      <FooterMark />
    </footer>
  );
}
