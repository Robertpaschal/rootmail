import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ChangeFeed } from "@/components/app/change-feed";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { PageHeader } from "@/components/app/page-header";
import { loadChanges, quietSentence } from "@/lib/changes";
import {
  DNS_DRIFT_GRACE_HOURS,
  REPUTATION_MIN_VERDICTS,
  REPUTATION_THROTTLE_PER_HOUR,
  REPUTATION_WINDOW_DAYS,
} from "@/lib/reputation";

export const metadata = { title: "Activity log · rootmail" };

/**
 * The destination the nav did not have.
 *
 * Every other route in this product is an OBJECT TYPE — messages, campaigns,
 * contacts, templates. Thirteen of fifteen. Meanwhile the system throttles
 * senders, pauses them, re-checks DNS hourly and sweeps reputation on a
 * schedule, and there was nowhere to go and read what it had done.
 * `docs/design/00-PHILOSOPHY.md` §8 measures the day-30 product by exactly one
 * sentence: *the operator has never once been surprised by an email problem
 * they learned about from their own customer.* This page is where that promise
 * is kept or broken.
 *
 * The bell is the entry point for this operational feed. Overview only shows
 * recent, attributable actions, not this generic feed or product release notes.
 */
export default async function ActivityPage() {
  const { changes, unreachable, clientsAvailable } = await loadChanges(30);

  if (unreachable) {
    return (
      <>
        <PageHeader title="Activity log" />
        <ConnectionErrorCard message="We couldn't reach your data just now." />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Activity log"
        description="What changed in this workspace, and who changed it."
      />

      <section className="rounded-2xl border bg-card p-5 shadow-e1 sm:p-6"><ChangeFeed changes={changes} quiet={quietSentence(changes.length > 0)} /></section>

      {/* The standing rules. A record of interventions means nothing without the
          thresholds they are measured against — and these are the real
          constants the worker enforces on, imported rather than retyped. */}
      <section className="mt-6 rounded-2xl border bg-card p-5 sm:p-6">
        <h2 className="text-sm font-medium">What Rootmail checks for you</h2>
        <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <Rule
            term="Bounces and complaints"
            def={`Each client's rates over the last ${REPUTATION_WINDOW_DAYS} days. As they climb we tell you, then slow that client to ${REPUTATION_THROTTLE_PER_HOUR} emails an hour, then stop it. Nobody is slowed or stopped before ${REPUTATION_MIN_VERDICTS} emails have arrived, bounced or been reported.`}
            href="/deliverability"
            hrefLabel="Deliverability"
          />
          <Rule
            term="Domain records"
            def={`Every client's records, every hour. If one goes missing we tell you, and you have ${DNS_DRIFT_GRACE_HOURS} hours to put it back before anything stops.`}
            href={clientsAvailable ? "/sub-tenants" : "/billing"}
            hrefLabel={clientsAvailable ? "Client domains" : "Plan & usage"}
          />
          <Rule
            term="Do-not-send list"
            def="Everyone who bounces, complains or unsubscribes goes on it as soon as we hear. It is checked before every send."
          />
          <Rule
            term="The record"
            def="Every message keeps what happened to it and who reported it. Nothing in it is rewritten."
            href="/compliance"
            hrefLabel="Proof & compliance"
          />
        </dl>
      </section>
    </>
  );
}

function Rule({
  term,
  def,
  href,
  hrefLabel,
}: {
  term: string;
  def: string;
  href?: string;
  hrefLabel?: string;
}) {
  return (
    <div>
      <dt className="text-sm font-medium">{term}</dt>
      <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {def}{" "}
        {href && hrefLabel ? (
          <Link href={href} className="whitespace-nowrap font-medium text-foreground hover:underline">
            {hrefLabel} <ArrowRight className="inline size-3" />
          </Link>
        ) : null}
      </dd>
    </div>
  );
}
