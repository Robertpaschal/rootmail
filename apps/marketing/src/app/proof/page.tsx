import type { Metadata } from "next";
import { Aurora, Line, type Station } from "@rootmail/design";
import { withShare } from "@/lib/share-meta";
import { PAGES } from "@/lib/site";
import { breadcrumbs, graph, ORG } from "@/lib/schema";
import { CtaButton } from "@/components/site/cta-button";
import { Footer } from "@/components/site/footer";
import { JsonLd } from "@/components/site/json-ld";
import { Navbar } from "@/components/site/navbar";
import { SealDemo } from "@/components/site/proof/seal-demo";

export const metadata: Metadata = withShare({ alternates: { canonical: "/proof" }, ...PAGES.proof }, "/proof");

/**
 * `/proof`: for someone who has to show that an email went out and what it
 * said. It opens on the seal itself, which they can try to break, then walks
 * one record, then says as plainly what a record does not prove.
 *
 * What is true today, and the words must stay inside it: the fingerprint
 * (SHA-256) is taken at sending; the signature (Ed25519) is made when the
 * record is asked for, over the message and its recorded events; checking it
 * needs no account. A receiving server saying yes is not a person reading.
 */

const RECORD: Station[] = [
  { label: "Handed to us", state: "witnessed", at: "09:14:02" },
  { label: "Sent", state: "witnessed", at: "09:14:03" },
  { label: "Accepted", state: "witnessed", at: "09:14:06" },
  { label: "Opened", state: "inferred", at: "09:21" },
  { label: "Replied", state: "witnessed", at: "11:47" },
];

const SHOWS = [
  ["What it said", "The fingerprint of the exact email. Change a comma and it stops matching."],
  ["Who it went to", "The address, the sender and the subject line, as they were."],
  ["When each thing happened", "Every step with its time and who reported it, in the order we learned it."],
  ["What their mail server answered", "It took the message, or it turned it away."],
] as const;

const DOESNT = [
  ["That a person read it", "An open is a guess, and the record marks it as one. A reply is not a guess."],
  ["That it sat in the inbox", "The other side's server says it took the message. It doesn't say which folder."],
  ["Who was holding the phone", "It names an address, and an address isn't a person."],
] as const;

const FAQ = [
  {
    q: "How do I prove an email was sent?",
    a: "Keep three things: what the email said, when it was sent, and what the receiving mail server answered. A copy in your Sent folder shows only the first, and you can edit it. Rootmail keeps all three for every email and gives them to you as one signed file.",
  },
  {
    q: "Is delivery the same as being read?",
    a: "No. Delivery means the receiving mail server took the message. Whether somebody read it is only ever a guess, unless they reply.",
  },
  {
    q: "Will it hold up in a dispute?",
    a: "It is evidence, and what it is worth is for whoever decides to judge. It gives them something they can check without taking your word, or ours.",
  },
  {
    q: "Do I have to turn this on before I send?",
    a: "No. Every email has a record from the moment it goes out, on every plan. You ask for it when somebody asks you.",
  },
  {
    q: "Can the other side check it without an account?",
    a: "Yes. They send us the file and we say whether the signature is good. The signature is standard Ed25519, so their own engineer can check it too.",
  },
];

export default function ProofPage() {
  return (
    <>
      <JsonLd
        data={graph(
          { "@type": "WebPage", "@id": "https://rootmail.io/proof", url: "https://rootmail.io/proof", name: PAGES.proof.title, description: PAGES.proof.description, publisher: ORG },
          breadcrumbs({ name: "Proof", path: "/proof" }),
        )}
      />
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        {/* 1 · the seal, to break */}
        <section className="relative isolate -mx-3 -mt-16 overflow-x-clip px-3 pb-16 pt-28 sm:-mx-5 sm:px-5 sm:pt-36 md:pb-24">
          <Aurora colors={["var(--brass)", "186 70% 60%", "150 40% 60%"]} alpha={0.22} size="75%" className="[mask-image:linear-gradient(black_60%,transparent)]" />
          <div aria-hidden="true" className="bg-dots pointer-events-none absolute inset-0 -z-20 [mask-image:radial-gradient(70%_60%_at_40%_25%,black,transparent)]" />
          <div className="container grid items-center gap-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16">
            <div className="text-center lg:text-left">
              <h1 className="display-xl text-balance">
                “I never got that email.” <em className="block">Here&apos;s the record.</em>
              </h1>
              <p className="lead mx-auto mt-6 max-w-xl text-balance text-ink-muted lg:mx-0">
                Rootmail keeps a record of every email you send: what it said, when it went, and what their mail server answered. Signed, so
                nobody has to take your word for it.
              </p>
              <div className="mt-8 flex justify-center lg:justify-start">
                <CtaButton label="Start free" size="lg" arrow />
              </div>
            </div>
            <SealDemo />
          </div>
        </section>

        {/* 2 · one record, end to end */}
        <section className="ground-ink ground-teal relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
          <Aurora colors={["186 70% 45%", "var(--brass)", "210 70% 55%"]} alpha={0.28} size="65%" />
          <div className="container py-16 md:py-24">
            <h2 className="display-l max-w-[18ch] text-balance">
              Five things happened. <em>All five are written down.</em>
            </h2>
            <div className="mt-10 rounded-[2rem] bg-white/[0.08] p-6 md:mt-14 md:p-10">
              <Line stations={RECORD} scale="page" fluid label="One email's record: handed to us, sent, accepted by their server, probably opened, replied." />
            </div>
            <p className="mt-8 max-w-2xl text-[16px] leading-relaxed text-ink-muted">
              A filled mark means somebody saw it happen: us, or the provider who told us. The hollow one is a guess, and it stays a guess in the
              file you hand over.
            </p>
          </div>
        </section>

        {/* 3 · what it shows, and what it can't */}
        <section className="container py-16 md:py-28">
          <h2 className="display-l max-w-[17ch] text-balance">
            What it proves, <em>and what it doesn&apos;t.</em>
          </h2>
          <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-16">
            <dl className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
              {SHOWS.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[1.25rem] font-semibold tracking-heading">{k}</dt>
                  <dd className="mt-2 text-[16px] leading-relaxed text-ink-muted">{v}</dd>
                </div>
              ))}
            </dl>
            <dl className="slab ground-linen ground-blush grid content-start gap-7 rounded-[2rem] p-7 md:p-9">
              {DOESNT.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-[1.05rem] font-semibold">{k}: no</dt>
                  <dd className="mt-1.5 text-[15.5px] leading-relaxed text-ink-muted">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* 4 · handing it over */}
        <section className="slab ground-linen ground-sky relative isolate overflow-clip rounded-[2.5rem] md:rounded-[3.5rem]">
          <div className="container grid gap-12 py-16 md:py-24 lg:grid-cols-2 lg:items-center lg:gap-16">
            <div>
              <h2 className="display-l max-w-[15ch] text-balance">
                Somebody asks. <em>You send a file.</em>
              </h2>
              <ol className="mt-9 grid gap-7">
                {[
                  ["Open the email in Rootmail", "Find it by the person's address. It is there, however long ago it went, for as long as you keep your history."],
                  ["Ask for its record", "We sign the message and everything that happened to it, then and there."],
                  ["Hand it over", "Their lawyer, auditor or bank checks the signature with one request, and no account."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-5">
                    <span className="display-num w-8 shrink-0 text-[2rem] font-semibold leading-none text-brass-text">{i + 1}</span>
                    <span>
                      <span className="block text-[1.15rem] font-semibold tracking-heading">{t}</span>
                      <span className="mt-1.5 block text-[16px] leading-relaxed text-ink-muted">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <figure className="min-w-0 rounded-[2rem] bg-[hsl(30_12%_10%)] p-6 text-[hsl(40_22%_94%)] shadow-e3 md:p-8">
              <figcaption className="text-[14px] opacity-70">Checking one takes a single request</figcaption>
              <pre className="mt-4 overflow-x-auto font-mono text-[13.5px] leading-8"><code>{`POST /v1/proof/verify
{ "bundle": …, "signature": … }

200 OK
{ "valid": true }`}</code></pre>
            </figure>
          </div>
        </section>

        {/* 5 · questions people type */}
        <section className="container py-16 md:py-28">
          <h2 className="display-l max-w-[20ch] text-balance">
            The questions people ask, <em>answered plainly.</em>
          </h2>
          <dl className="mt-12 grid gap-x-16 gap-y-11 md:grid-cols-2">
            {FAQ.map((f) => (
              <div key={f.q}>
                <dt className="text-[1.2rem] font-semibold tracking-heading">{f.q}</dt>
                <dd className="mt-2.5 text-[16px] leading-relaxed text-ink-muted">{f.a}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <Footer />
    </>
  );
}
