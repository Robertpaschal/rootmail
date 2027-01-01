import type { ReactNode } from "react";
import { Navbar } from "./navbar";
import { Footer } from "./footer";
import { Aurora } from "@rootmail/design";
import { LegalContents, LegalSwitch } from "./legal/legal-nav";

/**
 * The shell for the legal documents (`/legal/*`). The opening is full bleed
 * like every page's, with the five documents as one pill control and when
 * this one last changed. The document reads on a sheet that stands off the
 * ground, at a real reading measure, with an "On this page" list beside it
 * on wide screens. Section heads are set by descendant selector, so the five
 * pages write plain <h2>. No rules anywhere.
 */
export function DocPage({
  title,
  subtitle,
  updated,
  children,
}: {
  title: string;
  subtitle?: string;
  updated?: string;
  children: ReactNode;
}) {
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-10 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-14">
          <Aurora colors={["var(--brass)", "192 70% 60%", "262 70% 66%"]} alpha={0.16} size="70%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container text-center">
            <LegalSwitch />
            <h1 className="display-xl mx-auto mt-10 max-w-[16ch] text-balance">{title}</h1>
            {subtitle ? <p className="lead mx-auto mt-5 max-w-xl text-balance text-ink-muted">{subtitle}</p> : null}
            {updated ? (
              <p className="mt-6 inline-flex rounded-full bg-card/70 px-3.5 py-1.5 font-mono text-[12.5px] text-ink-muted shadow-e1" data-fact>
                last updated {updated}
              </p>
            ) : null}
          </div>
        </section>

        <section className="container pb-16 md:pb-24">
          <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-10">
            <div className="hidden lg:block">
              <div className="sticky top-28">
                <LegalContents target="legal-doc" />
              </div>
            </div>
            <div className="rounded-[2rem] bg-card px-6 py-10 shadow-e2 md:rounded-[2.5rem] md:px-12 md:py-14">
              <div
                id="legal-doc"
                className="max-w-[68ch] space-y-5 text-base leading-relaxed text-ink-muted [&_a]:font-medium [&_a]:text-brass-text [&_a]:underline [&_a]:underline-offset-4 [&_h2:first-child]:mt-0 [&_h2]:mt-12 [&_h2]:font-sans [&_h2]:text-[1.35rem] [&_h2]:font-semibold [&_h2]:tracking-heading [&_h2]:text-foreground [&_li]:ml-4 [&_li]:list-disc [&_strong]:text-foreground [&_ul]:space-y-1.5"
              >
                {children}
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
