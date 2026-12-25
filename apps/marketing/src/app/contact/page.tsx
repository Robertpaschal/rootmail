import type { Metadata } from "next";
import { Aurora } from "@rootmail/design";
import { withShare } from "@/lib/share-meta";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { cn } from "@/lib/utils";
import { fmt, MODEL } from "@/lib/plan-model";
import { ContactForm } from "./contact-form";
import { CtaButton } from "@/components/site/cta-button";

const AGREED_PLANS = [
  `past ${fmt(MODEL.bigger.emails)} emails a month`,
  `past ${fmt(MODEL.bigger.people)} people`,
  `past ${fmt(MODEL.bigger.clients)} clients`,
  "paying by invoice, on 30-day terms",
  "a signed data processing agreement",
];

// Each entry point lands on the right intent. `source` tags the lead so the team can
// triage by reason; `full` shows the sales/enterprise qualifying fields.
const TOPICS = {
  general: {
    label: "General",
    title: "Let’s talk.",
    blurb:
      "A question, some feedback, or just hello. We'll get back to you.",
    fact: "routes to · the team · usually within one business day",
    cta: "Send message",
    source: "contact_general",
    full: false,
  },
  sales: {
    label: "Sales",
    title: "Find the right plan.",
    blurb:
      "Planning a migration or scaling up? Tell us the use case and the volume, and we'll find your plan.",
    fact: "routes to · sales · emails · people · clients",
    cta: "Talk to sales",
    source: "contact_sales",
    full: true,
  },
  enterprise: {
    label: "Enterprise",
    title: "Bigger than our price list?",
    blurb: "Tell us your size and what you need, and we'll agree a price with you.",
    fact: "routes to · sales · scoped, then quoted",
    cta: "Contact sales",
    source: "contact_enterprise",
    full: true,
  },
  support: {
    label: "Support",
    title: "Get a hand.",
    blurb:
      "Tell us what's happening and we'll help. Signed in? The in-app assistant can often diagnose it faster.",
    fact: "routes to · support · assistant diagnoses in-app",
    cta: "Get help",
    source: "contact_support",
    full: false,
  },
} as const;

type TopicKey = keyof typeof TOPICS;
const isTopic = (v: string | undefined): v is TopicKey => v != null && v in TOPICS;
const hrefFor = (k: TopicKey) => (k === "general" ? "/contact" : `/contact?topic=${k}`);

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}): Promise<Metadata> {
  const { topic } = await searchParams;
  const t = TOPICS[isTopic(topic) ? topic : "general"];
  return withShare({ title: t.label === "General" ? "Contact" : t.label, description: t.blurb, alternates: { canonical: "/contact" } }, "/contact");
}

/**
 * `/contact`: one page with four doors. The topic is a segmented control of
 * real links (no script), the opening changes with it, and the form sits on a
 * card that stands off the ground. No rules or underlines anywhere.
 */
export default async function ContactPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const { topic } = await searchParams;
  const key: TopicKey = isTopic(topic) ? topic : "general";
  const t = TOPICS[key];

  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-16 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-24">
          <Aurora colors={["var(--brass)", "192 70% 60%", "16 95% 70%"]} alpha={0.2} size="70%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_50%_25%,black,transparent)]" />
          <div className="container">
            <nav aria-label="What are you writing about" className="mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-full bg-card/70 p-1 shadow-e1">
              {(Object.keys(TOPICS) as TopicKey[]).map((k) => (
                <a
                  key={k}
                  href={hrefFor(k)}
                  aria-current={k === key ? "page" : undefined}
                  className={cn(
                    "inline-flex h-10 shrink-0 items-center rounded-full px-4 text-[14px] font-medium transition-colors duration-interaction",
                    k === key ? "bg-foreground text-background shadow-e1" : "text-ink-muted hover:text-foreground",
                  )}
                >
                  {TOPICS[k].label}
                </a>
              ))}
            </nav>

            <div className="mt-12 grid grid-cols-1 gap-10 lg:mt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-16">
              <div className="min-w-0 text-center lg:sticky lg:top-28 lg:self-start lg:text-left">
                <h1 className="display-xl text-balance">{t.title}</h1>
                <p className="lead mx-auto mt-5 max-w-md text-balance text-ink-muted lg:mx-0">{t.blurb}</p>

                {key === "enterprise" ? (
                  <ul className="mt-8 flex flex-wrap justify-center gap-2 lg:justify-start">
                    {AGREED_PLANS.map((f) => (
                      <li key={f} className="rounded-full bg-card px-3.5 py-1.5 text-[13.5px] shadow-e1" data-fact>
                        {f}
                      </li>
                    ))}
                  </ul>
                ) : null}

                <div className="mt-8 flex flex-col items-center gap-3 lg:items-start">
                  <p className="text-[14.5px] text-ink-muted">Just want to start sending? No card needed.</p>
                  <CtaButton label="Start free" arrow />
                </div>
              </div>

              <div className="rounded-[2rem] bg-card p-6 shadow-e2 md:p-9">
                <ContactForm topic={{ source: t.source, cta: t.cta, full: t.full }} />
              </div>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
