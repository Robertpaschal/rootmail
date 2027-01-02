"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Check,
  HeartHandshake,
  Loader2,
  Mail,
  Network,
  Newspaper,
  Cloud,
  Rocket,
  Send,
  Split,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { Line, type Station } from "@rootmail/design";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BETA_RESEND_URL, CONFIRM_IN_APP_HREF, type FirstSendNote } from "@/lib/first-send-note";
import { FREE_LIMITS } from "@rootmail/core/pricing";
import { type OurSetup, ourSetupLimit } from "@/lib/our-setup";
import { completeOnboarding } from "./actions";

// ---------------------------------------------------------------------------
// Step data

const BUSINESS_TYPES = [
  { id: "ecommerce", label: "E-commerce & retail", desc: "Receipts, shipping updates, promotions", icon: ShoppingBag },
  { id: "saas", label: "SaaS or app", desc: "Your own product's receipts, resets and alerts", icon: AppWindow },
  { id: "platform", label: "Software that emails for its customers", desc: "Each customer gets their own domain, results and pause", icon: Network },
  { id: "agency", label: "Agency: I send for clients", desc: "Each client gets their own sending domain", icon: Briefcase },
  { id: "newsletter", label: "Newsletter & media", desc: "Editions, digests, and subscriber growth", icon: Newspaper },
  { id: "community", label: "Community & nonprofit", desc: "Member updates, events, and appeals", icon: HeartHandshake },
  { id: "other", label: "Something else", desc: "Tell us in a word or two", icon: Sparkles },
] as const;

const PROVIDERS = [
  { id: "ses", label: "Amazon SES" },
  { id: "sendgrid", label: "SendGrid" },
  { id: "mailgun", label: "Mailgun" },
  { id: "postmark", label: "Postmark" },
  { id: "mailchimp", label: "Mailchimp" },
  { id: "smtp", label: "In-house / SMTP" },
  { id: "none", label: "Just starting out" },
] as const;

/** Which setup their email goes out through. Every address and client can be moved later. */
type Setup = "ours" | "own" | "both";

// A curated list keeps the select fast; "Other" accepts free text downstream.
const COUNTRIES = [
  "United States", "United Kingdom", "Canada", "Australia", "Germany", "France",
  "Netherlands", "Spain", "Italy", "Ireland", "Sweden", "Norway", "Denmark",
  "Switzerland", "Austria", "Belgium", "Portugal", "Poland", "Nigeria", "Ghana",
  "Kenya", "South Africa", "Egypt", "India", "Singapore", "Japan", "Brazil",
  "Mexico", "Argentina", "United Arab Emirates", "Other",
];

// Map browser locale region → country name, so the select starts smart.
const REGION_TO_COUNTRY: Record<string, string> = {
  US: "United States", GB: "United Kingdom", CA: "Canada", AU: "Australia",
  DE: "Germany", FR: "France", NL: "Netherlands", ES: "Spain", IT: "Italy",
  IE: "Ireland", SE: "Sweden", NO: "Norway", DK: "Denmark", CH: "Switzerland",
  AT: "Austria", BE: "Belgium", PT: "Portugal", PL: "Poland", NG: "Nigeria",
  GH: "Ghana", KE: "Kenya", ZA: "South Africa", EG: "Egypt", IN: "India",
  SG: "Singapore", JP: "Japan", BR: "Brazil", MX: "Mexico", AR: "Argentina",
  AE: "United Arab Emirates",
};

// ---------------------------------------------------------------------------

export function OnboardingWizard({
  orgName,
  userName,
  sendNote = null,
  byoAvailable = false,
  ours = { perDay: null, confirmed: false },
}: {
  orgName: string;
  userName: string;
  /** Step 4's "confirm your address first" note, when sending is limited. */
  sendNote?: FirstSendNote | null;
  /** Bring-your-own-provider is on for this org (beta). */
  byoAvailable?: boolean;
  /** What Rootmail's own setup takes today, said where they pick it. */
  ours?: OurSetup;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Step 1 — business identity + compliance address
  const [businessName, setBusinessName] = useState(orgName);
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [country, setCountry] = useState("");

  // Step 2 — what describes them (multi-select + other)
  const [types, setTypes] = useState<string[]>([]);
  const [otherType, setOtherType] = useState("");

  // Step 3: which setup they want, and where they send from today
  const [provider, setProvider] = useState<string | null>(null);
  const [setup, setSetup] = useState<Setup | null>(null);

  // Smart prefill: country from the browser locale.
  useEffect(() => {
    if (country) return;
    const region = navigator.language.split("-")[1]?.toUpperCase();
    if (region && REGION_TO_COUNTRY[region]) setCountry(REGION_TO_COUNTRY[region]);
  }, [country]);

  // The address is only needed before marketing or sales email (the API and
  // worker refuse those without it, and say where to add it). Asking a stranger
  // for a street address before they have sent anything was the first wall on
  // the way to a first send, so a business name is enough to go on; a partly
  // filled address still has to be finished.
  const anyAddress = Boolean(addressLine.trim() || city.trim() || state.trim() || postalCode.trim());
  const step1Valid = businessName.trim() && (!anyAddress || (addressLine.trim() && city.trim() && country));

  const toggleType = (id: string) =>
    setTypes((t) => (t.includes(id) ? t.filter((x) => x !== id) : [...t, id]));

  // Entering the pitch saves the profile + completes onboarding — so every exit
  // from step 4 (checkout, free, even closing the tab) leaves the account sane.
  const finishProfile = () =>
    start(async () => {
      setError(null);
      const res = await completeOnboarding({
        business_name: businessName.trim(),
        // No address yet: send none, so a country alone never reads as one.
        ...(anyAddress
          ? {
              address_line: addressLine.trim(),
              city: city.trim(),
              state: state.trim() || undefined,
              postal_code: postalCode.trim() || undefined,
              country,
            }
          : {}),
        business_types: types.includes("other") && otherType.trim()
          ? [...types.filter((t) => t !== "other"), `other:${otherType.trim()}`]
          : types,
        previous_provider: provider,
      });
      if (res.error) {
        setError(res.error);
        return;
      }
      setStep(3);
      window.scrollTo({ top: 0 });
    });

  // It ends on a sent email, not on a price. Someone who has watched one message
  // arrive can judge a plan; before that it is only a gate.
  // Connecting an account or adding a customer comes first for those who asked for it.
  const connects = setup === "own" || setup === "both";
  const sendsForOthers = types.includes("platform") || types.includes("agency");
  const steps = ["Your business", "What you do", "How you send", sendsForOthers ? "Your first customer" : connects ? "Connect your account" : "Send your first email"];

  return (
    <div>
      <div className={cn("mx-auto mb-10 flex items-start gap-2", step === 0 ? "max-w-5xl" : "max-w-2xl")}>
        {steps.map((label, i) => (
          <div key={label} className="flex flex-1 flex-col gap-1.5">
            <div className={cn("h-1 rounded-full", i <= step ? "bg-primary" : "bg-secondary")} />
            <span className={cn("text-[12.5px]", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>
              {label}
            </span>
          </div>
        ))}
      </div>

      {step === 0 ? (
        <section className="mx-auto grid max-w-5xl gap-10 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
          <div>
          <h1 className="text-3xl font-semibold tracking-tight">
            {userName ? `Welcome, ${userName.split(" ")[0]}.` : "Welcome."}{" "}
            <em className="accent">Tell us who&apos;s sending.</em>
          </h1>
          <p className="mt-3 max-w-xl text-muted-foreground">
            By law (CAN-SPAM and its equivalents), marketing email has to show a real postal
            address. We add it to those footers for you. You can add it later under Settings →
            Sending.
          </p>

          <div className="mt-8 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ob-name">Business or organization name</Label>
              <Input id="ob-name" value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ob-addr">
                Street address <span className="font-normal text-muted-foreground">(optional for now)</span>
              </Label>
              <Input
                id="ob-addr"
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                placeholder="Street, P.O. box, or registered agent address"
                required={anyAddress}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="ob-city">City</Label>
                <Input id="ob-city" value={city} onChange={(e) => setCity(e.target.value)} required={anyAddress} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-state">State / region</Label>
                <Input id="ob-state" value={state} onChange={(e) => setState(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-zip">Postal / ZIP code</Label>
                <Input id="ob-zip" value={postalCode} onChange={(e) => setPostalCode(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ob-country">Country</Label>
              <Select
                id="ob-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                required
              >
                <option value="" disabled>
                  Select your country
                </option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              Shown only in the footer of marketing and sales emails. Never sold or shared.
            </p>
          </div>

          <div className="mt-8 flex justify-end">
            <Button type="button" disabled={!step1Valid} onClick={() => setStep(1)}>
              Continue <ArrowRight className="size-4" />
            </Button>
          </div>
          </div>
          <FooterPreview
            name={businessName}
            line={addressLine}
            city={city}
            state={state}
            postalCode={postalCode}
            country={country}
          />
        </section>
      ) : null}

      {step === 1 ? (
        <section className="mx-auto max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight">What best describes {businessName || "you"}?</h1>
          <p className="mt-2 text-muted-foreground">
            Pick all that apply. Your setup steps follow from it.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {BUSINESS_TYPES.map((t) => {
              const active = types.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggleType(t.id)}
                  className={cn(
                    "flex items-start gap-3.5 rounded-2xl p-4 text-left transition-[background-color,box-shadow]",
                    t.id === "other" && "sm:col-span-2",
                    active ? "bg-brass-tint ring-2 ring-brass" : "bg-well hover:bg-well/70",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-10 shrink-0 place-items-center rounded-xl",
                      active ? "bg-brass text-brass-ink" : "bg-card text-foreground",
                    )}
                  >
                    <t.icon className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-medium">
                      {t.label}
                      {active ? <Check className="size-4 text-brass-text" /> : null}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{t.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {types.includes("other") ? (
            <Input
              value={otherType}
              onChange={(e) => setOtherType(e.target.value)}
              placeholder="What do you do?"
              className="mt-3"
            />
          ) : null}

          <div className="mt-8 flex items-center justify-between">
            <Button type="button" variant="ghost" className="-ml-4" onClick={() => setStep(0)}>
              <ArrowLeft className="size-4" /> Back
            </Button>
            <Button type="button" disabled={types.length === 0} onClick={() => setStep(2)}>
              Continue <ArrowRight className="size-4" />
            </Button>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="mx-auto max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight">
            {byoAvailable ? "Who should carry your email?" : "How do you send email today?"}
          </h1>
          {byoAvailable ? (
            <>
              <p className="mt-2 text-muted-foreground">
                Your record stays in Rootmail either way, and you can change this later.
              </p>
              <div className="mt-8 grid gap-3 sm:grid-cols-2" role="group" aria-label="Who should carry your email?">
                <SetupCard active={setup === "ours"} onClick={() => setSetup("ours")} Icon={Mail} title="Rootmail's setup" note={ourSetupLimit(ours)}>
                  {ours.confirmed ? "Nothing to connect. Confirm your own inbox first, then you can send." : "Nothing to connect, and you can send straight away."}
                </SetupCard>
                <SetupCard active={setup === "own"} onClick={() => setSetup("own")} Icon={Cloud} title="A provider I have">
                  Connect Amazon SES, Mailgun or any mail server, and keep its sending limit.
                </SetupCard>
                <SetupCard active={setup === "both"} onClick={() => setSetup("both")} Icon={Split} title="Both" wide>
                  Pick one for each address you send from.
                </SetupCard>
              </div>
              <h2 className="mt-9 font-medium">Where do you send from today?</h2>
            </>
          ) : null}
          <p className={cn("text-muted-foreground", byoAvailable ? "mt-1 text-sm" : "mt-2")}>
            Moving from another provider? Bring your people and your do-not-send list with you.
          </p>

          <div className={cn("flex flex-wrap gap-2", byoAvailable ? "mt-4" : "mt-8")}>
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={provider === p.id}
                onClick={() => setProvider(provider === p.id ? null : p.id)}
                className={cn(
                  "min-h-11 rounded-full px-4 text-sm font-medium transition-colors",
                  provider === p.id ? "bg-foreground text-background" : "bg-well text-foreground hover:bg-well/70",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>

          {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}
          <div className="mt-8 flex items-center justify-between">
            <Button type="button" variant="ghost" className="-ml-4" onClick={() => setStep(1)}>
              <ArrowLeft className="size-4" /> Back
            </Button>
            <Button type="button" disabled={(byoAvailable ? !setup : !provider) || pending} onClick={finishProfile}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Continue <ArrowRight className="size-4" />
            </Button>
          </div>
        </section>
      ) : null}

      {step === 3 && (sendsForOthers || connects) ? <NextSteps router={router} connects={connects} customers={sendsForOthers} /> : null}
      {step === 3 && !sendsForOthers && !connects ? <FirstSend router={router} onSizePlan={() => router.push("/billing/change")} note={sendNote} ours={ours} /> : null}

    </div>
  );
}

// ---------------------------------------------------------------------------
// Step 4 — the evidence. One real email, on the real path, watched end to end.
//
// Nothing on this screen is a simulation. The stations below are drawn in the
// state they are actually in right now — every one of them `unknown`, because
// nothing has been sent yet — and the same component draws them again on the
// message page as they fill in. Drawing a hopeful pre-filled line here would be
// the exact flattering lie the rest of the system refuses.
//
// It is also the first and best moment to teach the rendering law: solid means
// we witnessed it, hollow means we inferred it. Somebody who learns that here
// reads every screen in the product correctly afterwards.

const FIRST_SEND_STATIONS: Station[] = [
  { label: "Queued", state: "unknown" },
  { label: "Sent", state: "unknown" },
  { label: "Delivered", state: "unknown" },
  { label: "Opened", state: "unknown" },
  { label: "Clicked", state: "unknown" },
];

function FirstSend({
  router,
  onSizePlan,
  note,
  ours,
}: {
  router: ReturnType<typeof useRouter>;
  onSizePlan: () => void;
  note: FirstSendNote | null;
  ours: OurSetup;
}) {
  return (
    <section className="mx-auto max-w-2xl">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          Now send one and watch it go.
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Send an email to your own address and watch this line fill in as each step is
          confirmed. It takes about two minutes.
        </p>
      </div>

      {note ? (
        <aside
          aria-label="Before you send"
          className="mt-6 rounded-2xl bg-brass-tint p-4 text-sm sm:p-5"
        >
          <p className="font-medium">{note.title}</p>
          <p className="mt-1 text-muted-foreground">{note.body}</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            <a
              href={CONFIRM_IN_APP_HREF}
              className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4 hover:no-underline"
            >
              {note.confirmLabel}
            </a>
            <a
              href={BETA_RESEND_URL}
              className="inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              {note.resendLabel}
            </a>
          </div>
        </aside>
      ) : null}

      <div className="mt-6 rounded-2xl bg-well p-5 sm:p-6">
        <div className="flex justify-center">
          <Line stations={FIRST_SEND_STATIONS} scale="page" label="Your first message has not been sent yet" />
        </div>
        <dl className="mt-7 grid gap-3 text-xs sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden
              className="mt-1 size-2 shrink-0 rounded-full bg-witnessed"
            />
            <div>
              <dt className="font-medium">Filled in: we saw it happen</dt>
              <dd className="text-muted-foreground">
                A provider confirmed it, or we did it ourselves.
              </dd>
            </div>
          </div>
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden
              className="mt-1 size-2 shrink-0 rounded-full border-2 border-foreground bg-background"
            />
            <div>
              <dt className="font-medium">Hollow: our best guess</dt>
              <dd className="text-muted-foreground">
                Some mail apps load pictures before anyone opens the email.
              </dd>
            </div>
          </div>
        </dl>
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <Button
          type="button"
          size="lg"
          className="w-full sm:w-auto"
          onClick={() => router.push("/messages/new")}
        >
          <Send className="size-4" /> Send my first email
        </Button>
        {/* `min-h-11` because these are real tap targets, not footnotes — a 20px
            link is under every touch-target minimum, and these are the two exits
            somebody on a phone is most likely to want. */}
        <div className="flex flex-wrap items-center justify-center gap-x-2 text-sm">
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded px-3 font-medium text-muted-foreground underline transition-colors duration-interaction ease-interaction hover:text-foreground"
            onClick={onSizePlan}
          >
            See plans
          </button>
          <button
            type="button"
            className="inline-flex min-h-11 items-center rounded px-3 font-medium text-muted-foreground underline transition-colors duration-interaction ease-interaction hover:text-foreground"
            onClick={() => router.push("/")}
          >
            Take me to the dashboard
          </button>
        </div>
        <p className="text-xs text-muted-foreground">
          Free covers {FREE_LIMITS.emails.toLocaleString("en-US")} emails a month. {ourSetupLimit(ours, "Rootmail's setup")}
        </p>
      </div>
    </section>
  );
}

/** One way to send, picked by pressing the card. What it can't do today is on the card. */
function SetupCard({ active, onClick, Icon, title, note, wide, children }: {
  active: boolean; onClick: () => void; Icon: typeof Cloud; title: string; note?: string | null; wide?: boolean; children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex items-start gap-3.5 rounded-2xl p-4 text-left transition-[background-color,box-shadow] sm:p-5",
        wide && "sm:col-span-2",
        active ? "bg-brass-tint ring-2 ring-brass" : "bg-well hover:bg-well/70",
      )}
    >
      <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", active ? "bg-brass text-brass-ink" : "bg-card text-foreground")}>
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-medium">{title}</span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{children}</span>
        {note ? <span className="mt-2 block text-sm font-medium">{note}</span> : null}
      </span>
    </button>
  );
}

/**
 * Step 4 for someone connecting an account or sending for customers: what is
 * between here and a first email, in order, each opening the page that does it.
 */
function NextSteps({ router, connects, customers }: { router: ReturnType<typeof useRouter>; connects: boolean; customers: boolean }) {
  const next = [
    ...(connects
      ? [{ title: "Connect your provider", body: "Amazon SES, Mailgun or any mail server, with its own sending limit.", href: "/settings/sender" }]
      : []),
    ...(customers
      ? [{ title: "Add your first customer", body: "Give us their domain and we give you the DNS records to pass on.", href: "/sub-tenants/new" }]
      : [{ title: "Add the address you send from", body: "Use one that your account already knows, or verify a new one.", href: "/settings/sender" }]),
    { title: customers ? "Send for them" : "Send your first email", body: "Then follow it from sent to delivered to answered.", href: "/messages/new" },
  ];
  return (
    <section className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold tracking-tight">
        {next.length === 2 ? "Two" : "Three"} steps to <em className="accent">{customers ? "their" : "your"} first email.</em>
      </h1>
      <ol className="mt-8 space-y-3">
        {next.map((n, i) => (
          <li key={n.title} className="flex items-start gap-4 rounded-2xl bg-well p-4 sm:p-5">
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold", i === 0 ? "bg-brass text-brass-ink" : "bg-card text-foreground")}>{i + 1}</span>
            <span className="min-w-0">
              <span className="block font-medium">{n.title}</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row">
        <Button type="button" size="lg" className="w-full sm:w-auto" onClick={() => router.push(next[0].href)}>
          {next[0].title} <ArrowRight className="size-4" />
        </Button>
        <button
          type="button"
          className="inline-flex min-h-11 items-center rounded px-3 text-sm font-medium text-muted-foreground underline transition-colors duration-interaction ease-interaction hover:text-foreground"
          onClick={() => router.push("/")}
        >
          Take me to the dashboard
        </button>
      </div>
    </section>
  );
}

/**
 * Where the address ends up, drawn live as it is typed: the bottom of a
 * newsletter, which is the only place it is ever shown. A person filling in a
 * legal footer sees the footer, not a paragraph about one.
 */
function FooterPreview({
  name,
  line,
  city,
  state,
  postalCode,
  country,
}: {
  name: string;
  line: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}) {
  const place = [city, [state, postalCode].filter(Boolean).join(" "), country].filter(Boolean).join(", ");
  const hasAddress = Boolean(line || place);
  return (
    <aside aria-label="Where your address appears" className="hidden lg:sticky lg:top-8 lg:block">
      <p className="mb-3 text-xs font-medium text-muted-foreground">Where this shows up</p>
      <div className="overflow-hidden rounded-3xl bg-card shadow-e2 ring-1 ring-border">
        <div className="space-y-3 p-5">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-brass text-[12px] font-semibold text-brass-ink">
              {(name || "Y").trim().charAt(0).toUpperCase()}
            </span>
            <span className="truncate text-sm font-medium">{name || "Your business"}</span>
            <span className="ml-auto text-[11px] text-muted-foreground">Newsletter</span>
          </div>
          <div className="h-24 rounded-2xl bg-[linear-gradient(135deg,hsl(var(--brass-tint)),hsl(var(--lilac)))]" />
          <div className="space-y-1.5">
            <div className="h-2.5 w-3/4 rounded-full bg-foreground/15" />
            <div className="h-2.5 w-full rounded-full bg-foreground/10" />
            <div className="h-2.5 w-5/6 rounded-full bg-foreground/10" />
          </div>
        </div>
        <div className="border-t border-dashed border-border bg-well px-5 py-4 text-center text-[11.5px] leading-relaxed text-muted-foreground">
          <p className="font-medium text-foreground">{name || "Your business"}</p>
          <p className={cn("transition-colors duration-interaction", hasAddress ? "text-foreground/80" : "italic")}>
            {hasAddress ? [line, place].filter(Boolean).join(", ") : "Your address appears here"}
          </p>
          <p className="mt-1 underline underline-offset-2">Unsubscribe</p>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Receipts, resets and sign-in links never show it.
      </p>
    </aside>
  );
}
