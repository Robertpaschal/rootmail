import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The domain check, offered where it is useful: a bright brass sheet with the
 * address box right in it. Submitting goes to /check?domain=…, which fills the
 * box there and waits for one press; nothing is looked up from here. Behind
 * the form, four record cards drift, drawn the way the check draws them:
 * solid where a record was found, dotted where it wasn't.
 */
export function Cta() {
  return (
    <section id="cta" className="cv-auto slab ground-brass relative isolate overflow-hidden rounded-[2.5rem] md:rounded-[3.5rem]">
      {/* Three record cards drifting behind the form: what the check draws. */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        {[
          { cls: "left-[4%] top-[14%] -rotate-6", rows: ["SPF", "found"], solid: true },
          { cls: "right-[6%] top-[10%] rotate-6", rows: ["DKIM", "found"], solid: true },
          { cls: "right-[10%] bottom-[12%] -rotate-3", rows: ["DMARC", "p=none"], solid: false },
          { cls: "left-[8%] bottom-[10%] rotate-3", rows: ["BIMI", "not set"], solid: false },
        ].map((c) => (
          <div
            key={c.rows[0]}
            className={`absolute hidden w-44 rounded-2xl bg-card/80 p-4 shadow-e2 backdrop-blur-sm md:block motion-safe:animate-float ${c.cls}`}
          >
            <p className="font-mono text-xs font-semibold">{c.rows[0]}</p>
            <div className="mt-2 flex items-center gap-2">
              <span className={`h-0.5 flex-1 ${c.solid ? "bg-foreground" : "border-t-2 border-dotted border-foreground/50"}`} />
              <span className="font-mono text-[11px] text-ink-muted">{c.rows[1]}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="container relative z-10 flex max-w-2xl flex-col items-center gap-6 py-20 text-center md:py-28">
        <h2 className="display-l text-balance">
          What does the internet <em>actually say</em> about your email?
        </h2>
        <p className="lead text-ink-muted">
          Type your web address. In about five seconds you&apos;ll see which records prove your email is
          really from you, solid where we checked, dotted where we couldn&apos;t.
        </p>

        <form action="/check" method="get" className="mt-2 flex w-full max-w-lg flex-col gap-2 rounded-full bg-card p-2 shadow-e3 sm:flex-row">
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
            className="h-12 min-w-0 flex-1 rounded-full bg-transparent px-5 font-mono text-[15px] outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <button type="submit" className={cn(buttonVariants({ size: "lg" }), "shrink-0")}>
            Check it
          </button>
        </form>

        <p className="text-sm text-ink-muted">No account. Nothing sent. Nothing stored.</p>
      </div>
    </section>
  );
}
