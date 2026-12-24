import Link from "next/link";
import { api } from "@/lib/rootmail";

/**
 * What a tester's limits really are. Prices and plan sizes don't apply to them,
 * and a tester who knows they have 12 emails today can plan a test around it.
 */
export async function BetaQuotaNote() {
  const billing = await api.getBilling().catch(() => null);
  const limit = billing?.limits.emails_per_day ?? null;
  const left = billing && limit !== null ? Math.max(0, limit - billing.usage.emails_today) : null;
  return (
    <div className="mb-5 rounded-3xl bg-brass-tint p-5 sm:p-6">
      <p className="font-semibold">
        {limit === null ? "You're testing Rootmail with no daily limit." : `You have ${left} of ${limit} emails left today.`}
      </p>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">
        {limit === null
          ? "Mail goes out through your own email account."
          : "It starts again at midnight UTC, and lifts when you connect your own Amazon SES or Mailgun account."}{" "}
        People you write to through Rootmail&apos;s account confirm their inbox first.{" "}
        <Link href="/testing#test-inboxes" className="font-medium text-foreground underline underline-offset-4">
          Set up test inboxes
        </Link>
      </p>
    </div>
  );
}
