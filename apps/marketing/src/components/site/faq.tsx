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
    q: "How do I send to a list?",
    a: "Import your contacts or paste them in, group them into a list, and send a campaign from the dashboard. Or set up a sequence that emails people over days. Coming from SendGrid, Postmark or Mailgun? Bring your contacts and suppression list straight over from an export, so everyone who opted out stays opted out.",
  },
  {
    q: "What do you do about deliverability?",
    a: "Four things. We authenticate with DKIM, SPF and DMARC and generate the records to publish. Before each send, we skip addresses that bounced or marked you as spam. We score you 0–100 from the last 7 days of real outcomes and name what is moving it. And we re-check your DNS hourly, so a record that disappears reaches you within the hour.",
  },
  {
    q: "Do I need my own domain?",
    a: "Start sending right away while you set up. To send from your own address (you@yourbusiness.com), paste a few DNS records we generate into your domain provider. The dashboard walks you through it and tells you the moment everything checks out. We do the waiting, so you never click verify twice.",
  },
  {
    q: "Can I use the email provider I already have?",
    a: "Yes. Connect Amazon SES, Mailgun or any mail server that speaks SMTP, and the email you choose goes out through your account, under your own limit. You keep using Rootmail's setup beside it if you like: each of your addresses, and each customer you send for, goes through one or the other, and you can move it later. You pay your provider for delivery, and the emails cost half as much here.",
  },
  {
    q: "Does it work the same with every provider?",
    a: "The record, replies, campaigns and controls are the same. What a provider tells us differs. Amazon SES and Mailgun report deliveries, bounces, complaints, opens and clicks back by themselves. A plain mail server reports none of those: bounces go to your own mailbox, so it's held to 500 emails a day. Rootmail's own setup takes up to 25 emails a day from each account for now, and 150 from everyone together, so it can be full on a busy day. Your own provider has neither limit.",
  },
  {
    q: "Is my data safe?",
    a: "Mail is encrypted in transit and credentials are stored only in protected form. Two-factor sign-in, login lockout and per-person permissions protect the account. Every request is scoped to your organization and workspace, and tests fail the build if that scoping ever slips. You can export everything or delete your account at any time.",
  },
  {
    q: "What does it cost?",
    a: `Three things: the emails you send, the people you market to and the clients you send for. ${fmt(MODEL.free.emailsPerMonth)} emails a month, ${fmt(MODEL.free.people)} people and ${MODEL.free.clients} clients are free. After that, ${fmt(MODEL.emails.blockSize)} emails cost ${usd(MODEL.emails.steps[0].price)}, 1,000 people cost ${usd(MODEL.people.steps[0].per1000)}, and the rates drop as you grow. Paid includes ${MODEL.paid.clientsIncluded} clients. Go over and your mail keeps going, up to a spending limit you set. Every feature is on both plans, a year costs ${MODEL.yearlyMonths} months, and nobody pays during the beta.`,
  },
  {
    q: "Are there webhooks?",
    a: "Yes. Point a webhook endpoint at your app and rootmail sends signed, idempotent events for the full lifecycle (delivered, opened, clicked, bounced, complained) plus inbound replies, with a per-endpoint delivery log you can inspect and replay.",
  },
  {
    q: "Can I send for my customers?",
    a: "Yes. Each one is a client in your account, and sends under their own name and domain, with their bounces, complaints, contacts and history scored and stored separately. We measure each client on its own and slow, then pause, the one going wrong, while the rest keep sending. Through Rootmail's setup clients share one route, so that lowers the risk of a bad neighbor without removing it. On your own account each client has a domain of its own at Mailgun, or a separate sender at Amazon SES.",
  },
  {
    q: "How is this different from Resend or Mailchimp?",
    a: "They carry your email and keep their own log of it, for as long as they choose. Rootmail keeps the record for you: product email and newsletters, replies and unsubscribes together, whoever carried each one. Move to another provider and it stays. And an open is shown as what it is, a tracking image loading, never as if it were a delivery the provider confirmed.",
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
