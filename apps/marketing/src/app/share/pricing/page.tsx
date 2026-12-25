import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import { ShareFrame } from "@/components/site/share/share-frame";
import { PricingThings } from "@/components/site/pricing/sections";

// Not a page for people: the frame scripts/share-capture.cjs photographs to
// make the pricing page's share card (app/pricing/opengraph-image.png). The
// page's own headline and its three tiles, set larger for the card's size.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function SharePricing() {
  return (
    <ShareFrame>
      <Aurora colors={["var(--brass)", "262 70% 66%", "192 70% 60%"]} alpha={0.24} size="70%" />
      <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_70%_at_50%_30%,black,transparent)]" />
      <h1 className="display-xl absolute inset-x-0 top-[108px] text-center !text-[72px] !leading-[0.98]">
        You pay for three things.
        <br />
        <em>The rest is yours.</em>
      </h1>
      <div className="absolute inset-x-0 bottom-[44px] flex justify-center">
        <div className="w-[860px] [zoom:1.25]">
          <PricingThings />
        </div>
      </div>
    </ShareFrame>
  );
}
