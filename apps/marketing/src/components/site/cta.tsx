
import { Aurora, ScrollFx } from "@rootmail/design";
import { CheckLive } from "./home/check-live";
import { CheckForm } from "./home/check-form";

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

          <CheckForm />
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
