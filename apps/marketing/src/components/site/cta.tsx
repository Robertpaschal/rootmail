import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { Aurora, ScrollFx } from "@rootmail/design";
import { CheckLive } from "./home/check-live";

/**
 * The domain check, offered where it is useful: a bright brass sheet with
 * light moving through it, the address box on one side and the check playing
 * itself on the other (check-live.tsx). Submitting goes to /check?domain=…,
 * which fills the box there and waits for one press; nothing is looked up
 * from here. On a phone the live check sits under the box, tipped up off the
 * page as it arrives.
 */
export function Cta() {
  return (
    <section id="cta" className="cv-auto slab ground-brass relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
      <Aurora colors={["14 90% 62%", "44 100% 60%", "330 70% 70%"]} alpha={0.45} size="75%" />

      <div className="container relative z-10 grid items-center gap-10 py-16 md:py-24 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:gap-16">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <h2 className="display-l max-w-[15ch] text-balance">
            What does the internet <em>actually say</em> about your email?
          </h2>
          <p className="lead mt-5 max-w-[34ch] text-ink-muted">
            Type your web address. Five seconds later you&apos;ll know whether the world believes it&apos;s really you.
          </p>

          <form action="/check" method="get" className="mt-8 flex w-full max-w-lg flex-col gap-2 rounded-[1.75rem] bg-card p-2 shadow-e3 sm:flex-row sm:rounded-full">
            <label htmlFor="cta-domain" className="sr-only">
              Your web address
            </label>
            <input
              id="cta-domain"
              name="domain"
              type="text"
              required
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              autoComplete="off"
              placeholder="yourbusiness.com"
              className="h-12 min-w-0 flex-1 rounded-full bg-transparent px-5 font-mono text-[16px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
            />
            <button type="submit" className={cn(buttonVariants({ size: "lg" }), "shrink-0")}>
              Check it
            </button>
          </form>
        </div>

        <ScrollFx mode="enter" className="relative mx-auto w-full max-w-md lg:max-w-none">
          <div className="sfx-settle">
            <CheckLive />
          </div>
        </ScrollFx>
      </div>
    </section>
  );
}
