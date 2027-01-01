import Link from "next/link";
import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import { CtaButton } from "@/components/site/cta-button";
import { DevFooter, DevNavbar } from "@/components/site/dev-shell";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SendCard } from "@/components/story/send-card";
import { Journey } from "@/components/story/journey";
import { CustomersAndRetry, NextDoors, OwnOrOurs, Sealed } from "@/components/story/scenes";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

/** What this site is, for search engines. The organization is defined on
 *  rootmail.io and only named here by its id. */
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": "https://developers.rootmail.io/#website",
      name: "rootmail developers",
      url: "https://developers.rootmail.io",
      inLanguage: "en",
      publisher: { "@id": "https://rootmail.io/#org" },
    },
    {
      "@type": "WebAPI",
      name: "rootmail API",
      description: SITE.description,
      url: "https://developers.rootmail.io",
      documentation: "https://developers.rootmail.io/docs",
      provider: { "@type": "Organization", "@id": "https://rootmail.io/#org", name: "rootmail", url: "https://rootmail.io" },
    },
  ],
};

/**
 * The developer home tells one story: a single email, from the four lines that
 * send it to the reply that comes back and the seal on its record. Each scene
 * is one beat of that email's life (docs/design/08-DEVELOPERS-DIRECTION.md):
 *
 *   1. Send       one request you can run, and the API's answer
 *   2-4. Journey  accepted, sent, delivered, opened (a guess), replied, played
 *                 by scrolling, with each webhook landing on your server
 *   5. Customers  one account, each customer on their own domain and pause
 *   6. Retry safe press it twice, it sends once
 *   7. Own or ours one field says which account an address goes through
 *   8. Sealed     the record, signed
 *   9. The footer closes the story: a key, the quickstart and the honest limits
 *
 * Code appears only where you would type it. Full samples live in the docs.
 */
export default function DevelopersHome() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <DevNavbar />
      <main id="main-content" tabIndex={-1} className="space-y-4 px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-12 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-20">
          <Aurora colors={["var(--brass)", "14 90% 64%", "262 70% 66%"]} alpha={0.22} size="80%" className="[mask-image:linear-gradient(black_55%,transparent)]" />
          <div aria-hidden="true" className="dev-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_50%_at_50%_25%,black,transparent)]" />
          <div className="container grid gap-10 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:gap-14">
            <div className="min-w-0 text-center lg:text-left">
              <h1 className="display-xl mx-auto max-w-[14ch] text-balance lg:mx-0 lg:text-[clamp(3.25rem,5vw,4.75rem)]">
                One request in. <em>Every step back.</em>
              </h1>
              <p className="lead mx-auto mt-6 max-w-[40ch] text-ink-muted lg:mx-0">
                Send an email from your code, then watch Rootmail tell your server what happened to it: sent, delivered, read, answered and sealed.
              </p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
                <CtaButton label="Get an API key" size="lg" arrow />
                <Link href="/docs/quickstart" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
                  Read the quickstart
                </Link>
              </div>
            </div>
            <SendCard />
          </div>
        </section>

        <Journey />
        <CustomersAndRetry />
        <OwnOrOurs />
        <Sealed />
        <NextDoors />
      </main>
      <DevFooter />
    </>
  );
}
