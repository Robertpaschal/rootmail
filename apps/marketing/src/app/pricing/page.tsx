import type { Metadata } from "next";
import { withShare } from "@/lib/share-meta";
import { Footer } from "@/components/site/footer";
import { Navbar } from "@/components/site/navbar";
import { BillLife, Extras, FreeAndPaid, PricingBuilder, PricingHero, PricingQuestions } from "@/components/site/pricing/sections";

export const metadata: Metadata = withShare({
  alternates: { canonical: "/pricing" },
  title: "Pricing",
  description:
    "You pay for three things: the emails you send, the people you market to and the clients you send for. Every feature is on every plan, and Free never ends. Open beta: nobody pays yet.",
}, "/pricing");

/**
 * The order of a purchase decision: what you pay for, your size and its bill,
 * the two plans, the four extras, how a bill behaves, then the questions.
 * Numbers live in lib/plan-model.ts; the layout never types one.
 */
export default function PricingPage() {
  return (
    <>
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
