import Link from "next/link";
import { formatUsd } from "@rootmail/core/pricing";
import { Check } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/rootmail";
import { cn } from "@/lib/utils";

/** What a 402 `feature_locked` says about the extra that opens a page. */
export interface FeatureLockedInfo {
  feature?: string;
  name?: string;
  price_cents?: number;
}

export function asFeatureLocked(details: unknown): FeatureLockedInfo {
  return (details ?? {}) as FeatureLockedInfo;
}

/** What each extra does for them. Nearly everything is included, so there are two. */
const PITCHES: Record<string, { headline: string; points: string[] }> = {
  compliance: {
    headline: "Prove everything you sent, over any dates.",
    points: [
      "One signed file of every message and what happened to it",
      "Anyone can check it, and any change to it shows",
      "Old mail deleted for you, on a schedule you set",
    ],
  },
  sso_scim: {
    headline: "Your team signs in the way they sign in to everything else.",
    points: [
      "Okta, Microsoft Entra ID and Google Workspace",
      "New teammates get in on their first sign-in",
      "People who leave lose access on their own",
    ],
  },
};

/** The page an extra opens, before it is bought: what it does, what it costs, and one button once it can be bought. */
export async function FeatureLocked({ info }: { info: FeatureLockedInfo }) {
  const onSale = (await api.getBilling().catch(() => null))?.purchases_open !== false;
  const pitch = info.feature ? PITCHES[info.feature] : undefined;
  return (
    <Card className="overflow-hidden md:grid md:grid-cols-[1fr_18rem]">
      <div className="p-6 sm:p-9">
        <h2 className="max-w-md text-2xl font-semibold leading-tight tracking-[-0.025em]">{pitch?.headline ?? info.name}</h2>
        <ul className="mt-6 space-y-3">
          {pitch?.points.map((p) => (
            <li key={p} className="flex items-start gap-3 text-sm">
              <Check className="mt-0.5 size-4 shrink-0 text-brass-text" />
              {p}
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col justify-end bg-brass-tint p-6 sm:p-9">
        <p className="text-sm text-muted-foreground">{info.name}</p>
        <p className="mt-1 text-4xl font-semibold tracking-[-0.035em]">
          {formatUsd(info.price_cents ?? 0)}
          <span className="ml-1 text-base font-normal tracking-normal text-muted-foreground">a month</span>
        </p>
        {onSale ? (
          <Link href={`/billing/change?extra=${info.feature}`} className={cn(buttonVariants(), "mt-6 w-full")}>
            Add it
          </Link>
        ) : (
          <p className="mt-6 text-sm font-medium">Not on sale yet</p>
        )}
      </div>
    </Card>
  );
}
