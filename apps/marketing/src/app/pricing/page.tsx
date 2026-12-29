import type { Metadata } from "next";
import { withShare } from "@/lib/share-meta";
import { breadcrumbs, graph } from "@/lib/schema";
import { PAGES } from "@/lib/site";
import { Footer } from "@/components/site/footer";
import { JsonLd } from "@/components/site/json-ld";
import { Navbar } from "@/components/site/navbar";
import { BillLife, Extras, FreeAndPaid, PricingBuilder, PricingHero, PricingQuestions } from "@/components/site/pricing/sections";

export const metadata: Metadata = withShare({
  alternates: { canonical: "/pricing" },
  ...PAGES.pricing,
}, "/pricing");

/**
 * The order of a purchase decision: what you pay for, your size and its bill,
 * the two plans, the four extras, how a bill behaves, then the questions.
 * Numbers live in lib/plan-model.ts; the layout never types one.
 */
export default function PricingPage() {
  return (
    <>
      <JsonLd data={graph(breadcrumbs({ name: PAGES.pricing.title, path: "/pricing" }))} />
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <PricingHero />
        <PricingBuilder />
        <FreeAndPaid />
        <Extras />
        <BillLife />
        <PricingQuestions />
      </main>
      <Footer />
    </>
  );
}
