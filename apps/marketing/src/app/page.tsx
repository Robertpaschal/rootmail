import { Suspense } from "react";
import { JsonLd } from "@/components/site/json-ld";
import { Navbar } from "@/components/site/navbar";
import { HomeHero } from "@/components/site/home/home-hero";
import { EveryEmail } from "@/components/site/home/every-email";
import { BouncedFlight, Flight } from "@/components/site/home/flight";
import { TwoWays } from "@/components/site/home/two-ways";
import { TwoTuesdays } from "@/components/site/home/two-tuesdays";
import { HandsOn } from "@/components/site/home/hands-on";
import { WhoCards } from "@/components/site/home/who-cards";
import { ProofBand } from "@/components/site/home/proof-band";
import { PriceTeaser } from "@/components/site/home/price-teaser";
import { Faq } from "@/components/site/faq";
import { Cta } from "@/components/site/cta";
import { Footer } from "@/components/site/footer";

export const metadata = { alternates: { canonical: "/" } };

/** Who we are and what the product is, for search engines. Only facts that
 *  are true today: the free allowance and the site's own addresses. */
const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://rootmail.io/#org",
      name: "rootmail",
      url: "https://rootmail.io",
      logo: "https://rootmail.io/apple-icon.png",
      email: "hello@rootmail.io",
    },
    { "@type": "WebSite", "@id": "https://rootmail.io/#website", name: "rootmail", url: "https://rootmail.io", inLanguage: "en", publisher: { "@id": "https://rootmail.io/#org" } },
    {
      "@type": "SoftwareApplication",
      "@id": "https://rootmail.io/#app",
      name: "rootmail",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      url: "https://rootmail.io",
      description: "Send your business's email and know what happened to every one: transactional and marketing email, one record per message.",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Free: 3,000 emails a month and 500 contacts" },
      publisher: { "@id": "https://rootmail.io/#org" },
    },
  ],
};

/**
 * THE HOMEPAGE, rebuilt around trying the product (§14, owner, 22 Dec 2026):
 * "the users' interactivity and experience leads the appreciation and idea of
 * the true product." Each section answers a stranger's question by letting
 * them do something, not by explaining:
 *
 *   1. HomeHero     What is this?          write an email, press send, watch it
 *                                          arrive and what rootmail tells you
 *   2. EveryEmail   What can I send?       one sentence of tappable email types
 *   3. TwoWays      How does it leave?     two roads, yours and ours, and a switch
 *   4. TwoTuesdays  Why not what I use?    the same email, the usual way vs ours
 *   5. HandsOn      How does it behave?    four small working demos
 *   6. WhoCards     Is it for me?          five postcards of real senders
 *   7. ProofBand    Can I trust it?        the house rule, and a sealed record
 *   8. Pricing      What does it cost?
 *   9. Faq          What am I still worried about?
 *   10. Cta          What do I do now?
 *
 * Between the sections, one email flies down the page (flight.tsx).
 *
 * The honesty rules hold in plain language: "confirmed" is solid, "a guess"
 * is dashed, unknown is left blank, every example is labelled as one, and no
 * capability is described before it ships. The older sections (the line,
 * the Tuesday deck, the threshold ladder, sub-tenancy, defaults, features)
 * stay in the repo for other pages and are no longer on this one.
 */
export default function HomePage() {
  return (
    <>
      <JsonLd data={jsonLd} />
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        {/* The hero is plain markup so it is always the first paint. Every
            section after it is its own Suspense boundary, so React hydrates
            the page in small pieces and yields between them on a slow phone.
            React streams a large boundary after the shell and moves it into
            place with a script; below the hero that happens off screen, so
            nothing visible moves (23 Dec: with the hero bounded too, the
            first paint showed pricing at the top, CLS 0.995). */}
        <HomeHero />
        <Flight leg="leaves" />
        <Suspense><EveryEmail /></Suspense>
        {/* Not wrapped, like the prices below: it reads today's limit. */}
        <TwoWays />
        <Flight leg="arrives" />
        <Suspense><TwoTuesdays /></Suspense>
        <BouncedFlight />
        <Suspense><HandsOn /></Suspense>
        <Flight leg="reply" />
        <Suspense><WhoCards /></Suspense>
        <Suspense><ProofBand /></Suspense>
        {/* Not wrapped: it is async (it reads the live prices), and a boundary
            around it would stream it in late and push the footer down. */}
        <PriceTeaser />
        <Suspense><Faq /></Suspense>
        <Suspense><Cta /></Suspense>
        <Flight leg="home" />
      </main>
      <Footer />
    </>
  );
}
