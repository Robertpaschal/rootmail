import type { Metadata } from "next";
import { ShareFrame } from "@/components/site/share/share-frame";
import { HomeShareCard } from "@/components/site/share/home-card";

// Not a page for people: the frame scripts/share-capture.cjs photographs to
// make rootmail.io's share card (app/opengraph-image.png).
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function ShareHome() {
  return (
    <ShareFrame>
      <HomeShareCard />
    </ShareFrame>
  );
}
