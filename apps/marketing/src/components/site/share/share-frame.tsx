import type { ReactNode } from "react";
import { Logo } from "../logo";

/**
 * The 1200x630 frame a share card is photographed in (scripts/share-capture.cjs
 * opens /share/<page> in WebKit at exactly that size). Everything inside is the
 * site's own components and tokens, so a card is the page's real design, laid
 * out for the card's wide shape rather than cropped from a screenshot. Theme
 * comes from the class on <html>, as on every page.
 */
export function ShareFrame({ children, mark = true }: { children: ReactNode; mark?: boolean }) {
  return (
    <div data-share-frame className="relative isolate h-[630px] w-[1200px] overflow-hidden bg-background text-foreground">
      {children}
      {mark ? (
        <div className="absolute left-12 top-9 z-10 origin-top-left scale-[1.6]">
          <Logo />
        </div>
      ) : null}
    </div>
  );
}
