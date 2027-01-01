import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/rootmail";
import { cn } from "@/lib/utils";

/**
 * Setup-progress on the Overview. Computes completion from the account's own data,
 * tells the user how much is left (steps + rough time), and calls out the steps that
 * are genuinely blocking — chiefly verifying a sending address, without which you
 * can't send from your own domain. Hides itself once everything's done; fail-quiet.
 */
interface Step {
  done: boolean;
  label: string;
  desc: string;
  href: string | null;
  minutes: number;
  /** Blocks the core job (sending from your own address) until it's done. */
  crucial?: boolean;
  /** Shown under an incomplete crucial step so "what's next" is never a mystery. */
  sub?: string[];
}

export async function OnboardingChecklist() {
  let emailVerified = false;
  let onboarded = true;
  let hasVerifiedSender = false;
  let lists = 0;
  let growthOn = false;
  let templates = 0;
  let messages = 0;
  let replyDecided = false;
  let needsRecipient = false;
  let hasRecipient = false;
  let platform = false;
  let customers = 0;
  let ownAccount = false;
  let canConnect = false;
  let wantsOwn = false;
  let org: { postal_address?: string | null; reply_mode?: string; business_types?: string[]; previous_provider?: string | null } | null = null;
  try {
    const [me, snd, l, t, m, organization, threads, clients, provider] = await Promise.all([
      api.me(),
      api.listSenders(),
      api.listLists(),
      api.listTemplates(),
      api.listMessages({ limit: 100 }),
      api.getOrganization().catch(() => null),
      api.listThreads().catch(() => ({ data: [] })),
      api.listSubTenants().catch(() => ({ data: [] })),
      api.getSendingProvider().catch(() => null),
    ]);
    emailVerified = me.user.email_verified;
    const access = await api.sendingAccess().catch(() => null);
    needsRecipient = access?.required ?? false;
    hasRecipient = access?.data.some(r => r.status === "verified") ?? false;
    onboarded = me.onboarding_completed ?? true; // undefined (older API) → don't nag
    hasVerifiedSender = snd.data.some((s) => s.status === "verified");
    lists = l.data.length;
    growthOn = l.data.some((x) => x.signup_enabled);
    templates = t.data.length;
    messages = m.data.filter((x) => ["sent", "delivered", "bounced", "complained"].includes(x.status)).length;
    // "Done" once they've either chosen to handle replies in their own mailbox or
    // actually have a conversation flowing into the inbox.
    org = organization;
    customers = clients.data.length;
    // Someone who sends for others: they said so when they joined, or they
    // already have a customer here. Their steps are a different list.
    platform = customers > 0 || Boolean(org?.business_types?.some((x) => x === "platform" || x === "agency"));
    canConnect = provider?.byo === true;
    ownAccount = canConnect && (provider?.status === "active" || provider?.status === "awaiting_feedback");
    // Only for those who have one to connect; Rootmail's setup needs no step.
    wantsOwn = ownAccount || ["ses", "mailgun", "smtp"].includes(org?.previous_provider ?? "");
    if (platform && clients.data.some((c) => c.verified_at)) hasVerifiedSender = true;
    replyDecided = org?.reply_mode === "own_mailbox" || threads.data.length > 0;
  } catch {
    return null;
  }

  /**
   * ORDER IS THE ARGUMENT HERE, and it used to be backwards.
   *
   * "Send your first email" was step 7 of 8 — behind a business profile, a
   * postal address, a contacts import, a signup widget and a template design.
   * By the checklist's own minute estimates that is ~21 minutes of
   * configuration before a single witnessed delivery: the sequence asked for
   * faith first and gave evidence last.
   *
   * `docs/design/00-PHILOSOPHY.md` §8 sets hour one: *send one real email to
   * yourself and watch the line complete.* Not a sandbox simulation — the real
   * path, the real provider, the real record. So the order is now
   *
   *   evidence (verify who you are → send one → watch it land)
   *   then reach (your own domain, an audience, growth)
   *   then craft (a design, replies)
   *
   * The MECHANICS are untouched: completion is still computed from live data,
   * `crucial` still marks what genuinely blocks, the minute estimates are still
   * honest, and it still hides itself when finished. Hrefs point at the place
   * that actually does that job (Mail compose, sender settings, onboarding or
   * the settings hub) — they do not dump every leftover step at /settings/sender.
   */
  const steps: Step[] = [
    {
      done: emailVerified,
      label: "Verify your email",
      desc: "Sending starts once this is done.",
      href: null,
      minutes: 1,
    },
    ...(canConnect && wantsOwn ? [{
      done: ownAccount,
      label: "Connect the account you send from",
      desc: "Your own Amazon SES, Mailgun or mail server, with its own sending limit.",
      href: "/settings/sender",
      minutes: 5,
    }] : []),
    ...(platform ? [{
      done: customers > 0,
      label: "Add your first customer",
      desc: "Give us their domain and we give you the DNS records to pass on.",
      href: "/sub-tenants/new",
      minutes: 2,
      crucial: true,
    }] : []),
    ...(needsRecipient && !ownAccount ? [{
      done: hasRecipient,
      label: "Confirm an inbox to test with",
      desc: "During the beta, AWS asks each recipient to confirm their inbox once.",
      href: "/testing#test-inboxes",
      minutes: 2,
      crucial: true,
    }] : []),
    platform ? {
      done: hasVerifiedSender,
      label: "Verify your customer's domain",
      desc: "They add the DNS records at the company where they bought it. We keep checking until they're in.",
      href: customers > 0 ? "/sub-tenants" : "/sub-tenants/new",
      minutes: 5,
      crucial: customers > 0,
    } : {
      done: hasVerifiedSender,
      label: "Set up a sending address",
      desc: "Choose your authenticated beta address or verify an address of your own before sending.",
      href: "/settings/sender",
      minutes: 5,
      crucial: true,
      sub: [
        "Open Settings → Sending",
        "Choose a beta address, or add and verify your own",
      ],
    },
    {
      done: messages > 0,
      label: "Send an email and follow its record",
      desc: ownAccount ? "Send one, then open its message record." : "Send to a confirmed test inbox, then open its message record.",
      href: "/messages/new",
      minutes: 2,
    },
    {
      done: onboarded && Boolean(org?.postal_address?.trim()),
      label: "Complete your business profile",
      desc: "Add your business details and the postal address shown on your marketing emails.",
      href: onboarded ? "/settings" : "/onboarding",
      minutes: 2,
    },
    ...(platform ? [] : [{
      done: lists > 0,
      label: "Build your audience",
      desc: "Import or add the people you want to reach.",
      href: "/contacts?add=import",
      minutes: 3,
    }]),
    {
      done: templates > 0,
      label: "Design an email",
      desc: "Start from a layout in the studio.",
      href: "/templates/new",
      minutes: 5,
    },
    ...(platform ? [] : [{
      done: growthOn,
      label: "Turn on audience growth",
      desc: "Let people subscribe through a signup page or an embedded form.",
      href: "/contacts?tab=audiences",
      minutes: 2,
    }]),
    {
      done: replyDecided,
      label: "Choose where replies arrive",
      desc: "Choose whether replies arrive here or in your own mailbox.",
      href: "/inbox",
      minutes: 1,
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null; // fully set up → hide

  const minutesLeft = steps.filter((s) => !s.done).reduce((sum, s) => sum + s.minutes, 0);
  const donePct = Math.round((doneCount / steps.length) * 100);

  return (
    <Card className="relative mb-6 overflow-hidden border-transparent bg-card shadow-e2">
      <div aria-hidden="true" className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-[radial-gradient(closest-side,hsl(var(--brass)/0.18),transparent)]" />
      <CardHeader className="relative p-5 sm:p-6">
        <div className="flex items-center gap-4">
          {/* A ring that fills as steps are done. */}
          <div
            role="progressbar"
            aria-label="Account setup"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={doneCount}
            aria-valuetext={`${doneCount} of ${steps.length} steps complete`}
            className="relative grid size-16 shrink-0 place-items-center"
          >
            <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden="true">
              <circle cx="18" cy="18" r="15.5" fill="none" stroke="hsl(var(--secondary))" strokeWidth="3.5" />
              <circle
                cx="18"
                cy="18"
                r="15.5"
                fill="none"
                stroke="hsl(var(--brass))"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={`${(donePct / 100) * 97.4} 97.4`}
                className="transition-[stroke-dasharray] duration-narrative ease-narrative"
              />
            </svg>
            <span className="text-sm font-semibold tabular-nums">
              {doneCount}/{steps.length}
            </span>
          </div>
          <div className="min-w-0">
            <CardTitle className="text-xl tracking-heading">Finish setting up rootmail</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">
              {doneCount} of {steps.length} done, about {minutesLeft} minutes left.
            </p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 px-5 pb-5 sm:px-6 sm:pb-6">
        {/* One step leads: the one that blocks sending gets a card of its
            own. The rest read as a single list on a raised tray, so the
            checklist is not the same card shape repeated (owner, 23 Dec:
            repetition reads as predictable and skippable). */}
        {steps.filter((s) => !s.done && s.crucial).map((s) => (
          <div
            key={s.label}
            className="group/step flex flex-wrap items-start gap-3 rounded-2xl border border-acted/40 bg-acted-tint/40 p-4 ring-1 ring-acted/20 sm:flex-nowrap sm:p-5"
          >
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-acted" />
            <div className="min-w-0 flex-1 basis-[calc(100%-2rem)] sm:basis-auto">
              <div className="flex flex-wrap items-center gap-x-2">
                <p className="text-base font-semibold tracking-heading">{s.label}</p>
                <span className="rounded-full bg-acted-tint px-1.5 py-0.5 text-[12px] font-semibold uppercase tracking-wide text-acted">
                  Required to send
                </span>
                <span className="text-[12.5px] text-muted-foreground">~{s.minutes} min</span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.desc}</p>
              {s.sub ? (
                <ol className="mt-1.5 space-y-0.5">
                  {s.sub.map((step, i) => (
                    <li key={step} className="flex gap-1.5 text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">{i + 1}.</span> {step}
                    </li>
                  ))}
                </ol>
              ) : null}
            </div>
            {s.href ? (
              <Link
                href={s.href}
                aria-label={`Set up: ${s.label}`}
                className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 text-sm font-medium text-background transition-colors duration-interaction hover:bg-foreground/90 max-sm:ml-8"
              >
                Set up <ArrowRight className="size-3.5 transition-transform duration-interaction group-hover/step:translate-x-0.5" />
              </Link>
            ) : null}
          </div>
        ))}
        {steps.some((s) => !s.done && !s.crucial) ? (
          <ol className="checklist-tray rounded-2xl p-1.5">
            {steps.filter((s) => !s.done && !s.crucial).map((s, i) => {
              const row = (
                <>
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brass-tint font-mono text-xs font-semibold text-brass-text">
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-medium">{s.label}</span>
                      <span className="text-[12.5px] text-muted-foreground">~{s.minutes} min</span>
                    </span>
                    <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{s.desc}</span>
                  </span>
                  {s.href ? (
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform duration-interaction group-hover/row:translate-x-0.5 group-hover/row:text-foreground" />
                  ) : null}
                </>
              );
              return (
                <li key={s.label}>
                  {s.href ? (
                    <Link
                      href={s.href}
                      aria-label={`Continue: ${s.label}`}
                      className="group/row flex min-h-14 items-start gap-3 rounded-xl px-3 py-3 transition-colors duration-interaction hover:bg-card focus-visible:bg-card"
                    >
                      {row}
                    </Link>
                  ) : (
                    <div className="flex min-h-14 items-start gap-3 px-3 py-3">{row}</div>
                  )}
                </li>
              );
            })}
          </ol>
        ) : null}
        {doneCount > 0 ? (
          <details className="group pt-1">
            <summary className="cursor-pointer rounded-md py-2 text-sm font-medium text-muted-foreground hover:text-foreground">
              {doneCount} completed {doneCount === 1 ? "step" : "steps"}
            </summary>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {steps.filter((s) => s.done).map((s) => (
                <li key={s.label} className="flex items-start gap-2 text-sm">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-witnessed" />
                  <div><p className="font-medium">{s.label}</p><p className="mt-1 leading-relaxed text-muted-foreground">{s.desc}</p></div>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}
