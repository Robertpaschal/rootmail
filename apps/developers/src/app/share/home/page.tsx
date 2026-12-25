import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import { Logo } from "@/components/site/logo";
import { SendCard } from "@/components/story/send-card";

// Not a page for people: the frame scripts/share-capture.cjs photographs at
// 1200x630 to make the developer site's share card (app/opengraph-image.png).
// It is the home page's own opening: the headline beside the run card, which
// runs once by itself and shows the API's answer.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function ShareDevelopersHome() {
  return (
    <div data-share-frame className="relative isolate h-[630px] w-[1200px] overflow-hidden bg-background text-foreground">
      <Aurora colors={["var(--brass)", "14 90% 64%", "262 70% 66%"]} alpha={0.26} size="70%" />
      <div aria-hidden="true" className="dev-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_40%_40%,black,transparent)]" />
      <div className="absolute left-12 top-9 z-10 origin-top-left scale-[1.6]">
        <Logo />
      </div>
      <div className="grid h-full grid-cols-[1fr_1.05fr] items-center gap-12 px-16 pt-10">
        <h1 className="display-xl !text-[74px] !leading-[0.98]">
          One request in.
          <br />
          <em>Every step back.</em>
        </h1>
        <div className="share-send">
          <SendCard />
        </div>
      </div>
    </div>
  );
}
