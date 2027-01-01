import { Aurora } from "@rootmail/design";
import { FaqAccordion } from "./faq-accordion";
import { FaqSplit } from "./faq-split";
import { fmt, MODEL, usd } from "@/lib/plan-model";

/**
 * "What am I still worried about?"
 *
 * Two edits beyond the restyle, both about claims rather than looks:
 *
 * 1. The old data answer said your data is isolated so that "no other customer
 *    can EVER see it". An absolute in the future tense is a claim no codebase
 *    can earn; the honest version names the scoping and names the tests that
 *    exist to catch a regression in it (`apps/api/src/routes/isolation.test.ts`,
 *    which drives real HTTP against a real database).
 * 2. "How does rootmail keep my email out of spam?" promised an outcome nobody
 *    can promise. The question now asks what we DO, which is a question we can
 *    answer completely.
 *
 * A `<details name="faq">` list is the correct control here and it stays.
 *
 * ── WHY IT DIDN'T FEEL SMOOTH, MEASURED (2026-08-31) ────────────────────────
 * The owner: *"questions and answers, the opening and closing… should feel
 * smooth. Right now, it doesn't… it feels flat."* Both halves were true and
 * both were mechanical:
 *
 * 1. **The timing was one tier out.** Read off the built page, the transition
 *    was `block-size 0.1s` — `--t-interaction`, chosen on the reasoning that a
 *    disclosure answers a click. 100ms across ~150px of panel does not read as
 *    opening; it reads as appearing. It is `--t-narrative` on `--ease-narrative`
 *    now, which front-loads hard: ~85% open by 245ms, then it settles. The
 *    answer also slides down 8px as it arrives — transform only, never opacity,
 *    so with the transition dead it is a paragraph eight pixels out of place
 *    rather than a paragraph that is not there.
 * 2. **Open and closed were the same surface.** A ruled row growing taller is
 *    not a state change you can see from across the room. The list is a pressed
 *    tray now and the open row is lifted OUT of it, on the raised ground with
 *    elevation under it — the same tray-and-lift vocabulary as the hero deck,
 *    the pricing meters and the defaults list, so the page reads as one system.
 *
 * The easing lives in `globals.css` on `.faq-item` / `::details-content`, not
 * here, because it needs a pseudo-element. Both halves are progressive: with no
 * `::details-content` support the panel snaps open, which is what it did before.
 */
const faqs = [
  {
    q: "Can I keep my own Amazon account?",
    a: "Yes. You connect it once from the dashboard and rootmail sends through your account, with your sending limit. Its access covers email only, and you can take it back in Amazon at any time. Each of your customers gets a separate sender inside it, so Amazon counts them one by one too. You pay Amazon for delivery and rootmail half price for the emails. Mailgun and other providers that speak SMTP connect as well.",
  },
  {
    q: "What happens when one customer sends to a bad list?",
    a: "We measure each customer's bounces and complaints on their own. Past 5% bounced you get an email, past 8% that customer slows to 60 an hour, and past 10% they're paused until you say otherwise. The others keep sending. If you send through rootmail's account rather than your own, customers share one route, so this lowers the risk of a bad neighbor but can't remove it.",
  },
  {
    q: "What do my customers have to do?",
    a: "Add a few DNS records at the company where they bought their domain. You get the exact records to pass on, through the API or from the dashboard, and we keep checking until they're in. After that their email comes from their own address and they never need an account here.",
  },
  {
    q: "How is this different from Resend or Mailchimp?",
    a: "They're built for a company sending its own mail. Resend lets you add many domains, but they share one reputation. Here each customer has their own results, limits, do-not-send list and pause, and replies come back filed under the right one. Product email and newsletters live together, so an unsubscribe is honored in both places it should be and nowhere it shouldn't.",
  },
  {
    q: "What do you do about deliverability?",
    a: "Four things. We authenticate with DKIM, SPF and DMARC and generate the records to publish. Before each send, we skip addresses that bounced or marked you as spam. We score you 0–100 from the last 7 days of real outcomes and name what is moving it. And we re-check your DNS hourly, so a record that disappears reaches you within the hour.",
  },
  {
    q: "Are there webhooks?",
    a: "Yes. Point a webhook endpoint at your app and rootmail sends signed, idempotent events for the full lifecycle (delivered, opened, clicked, bounced, complained) plus inbound replies, with a per-endpoint delivery log you can inspect and replay.",
  },
  {
    q: "What does it cost?",
    a: `Three things: the emails you send, the people you market to and the clients you send for. ${fmt(MODEL.free.emailsPerMonth)} emails a month, ${fmt(MODEL.free.people)} people and ${MODEL.free.clients} clients are free. After that, ${fmt(MODEL.emails.blockSize)} emails cost ${usd(MODEL.emails.steps[0].price)}, 1,000 people cost ${usd(MODEL.people.steps[0].per1000)}, and the rates drop as you grow. Paid includes ${MODEL.paid.clientsIncluded} clients. Go over and your mail keeps going, up to a spending limit you set. Every feature is on both plans, a year costs ${MODEL.yearlyMonths} months, and nobody pays during the beta.`,
  },
  {
    q: "Is my data safe?",
    a: "Mail is encrypted in transit and credentials are stored only in protected form. Two-factor sign-in, login lockout and per-person permissions protect the account. Every request is scoped to your organization and workspace, and tests fail the build if that scoping ever slips. You can export everything or delete your account at any time.",
  },
];

export function Faq() {
  return (
    <section className="cv-auto relative isolate mt-3 overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
      {/* The owner's reference palette: the warm page with a soft sage light
          and brass drifting through it. */}
      <Aurora colors={["150 40% 60%", "var(--brass)", "150 30% 50%"]} alpha={0.16} size="70%" />
      <div className="container py-14 md:py-24">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2 className="display-l text-balance">Good questions, <em>plain answers.</em></h2>
        </div>

        <FaqSplit faqs={faqs} />

        <div className="lg:hidden">
          <FaqAccordion faqs={faqs} />
        </div>
      </div>
    </section>
  );
}
