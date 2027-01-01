import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { CtaButton } from "./cta-button";
import { getBetaLimits } from "@/lib/pricing";
import { BetaCapLine } from "./beta-cap";
import { Logo } from "./logo";
import { SiteFooter, type FooterGroup } from "@rootmail/design";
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

const GROUPS: FooterGroup[] = [
  {
    title: "Product",
    links: [
      { href: "/pricing", label: "Pricing" },
      { href: "/check", label: "Check a domain" },
      { href: "/proof", label: "Proof of sending" },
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

export async function Footer() {
  return (
    <SiteFooter
      linkAs={Link}
      title={<>Send your first email <em>today.</em></>}
      figure={FREE_SENDS_A_MONTH}
      figureLine={
        <>
          sends a month, free. {FREE_CONTACTS} contacts. No card.
          <BetaCapLine as="span" beta={await getBetaLimits()} className="mx-auto mt-2 block max-w-md text-[15px] font-normal text-ink-muted" />
        </>
      }
      actions={
        <>
          <CtaButton label="Start free" size="lg" arrow className="w-full sm:w-auto" />
          <Link
            href="/check"
            className="press inline-flex h-12 items-center justify-center gap-2 rounded-full bg-card/60 px-6 text-sm font-semibold transition-colors duration-interaction hover:bg-card"
          >
            Check a domain <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </>
      }
      groups={[PRODUCT, COMPANY]}
      legal={LEGAL.links}
      themeToggle={<ThemeToggle />}
      logo={<Logo />}
    />
  );
}
