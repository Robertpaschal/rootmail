import type { Metadata } from "next";
import { ShareFrame } from "@/components/site/share/share-frame";
import { PricingHero } from "@/components/site/pricing/sections";

// Not a page for people: the frame scripts/share-capture.cjs photographs to
// make the pricing page's share card. The page's real opening, fitted to the card.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SharePricing() {
  return (
    <ShareFrame>
      <div className="share-fit absolute inset-0 flex items-center justify-center">
        <div className="share-fit-inner w-[1200px]">
          <PricingHero />
        </div>
      </div>
    </ShareFrame>
  );
}
