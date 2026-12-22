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
  Newspaper,
  Rocket,
  Send,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import { Line, type Station } from "@rootmail/design";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BETA_RESEND_URL, CONFIRM_IN_APP_HREF, type FirstSendNote } from "@/lib/first-send-note";
import { completeOnboarding } from "./actions";

// ---------------------------------------------------------------------------
// Step data

const BUSINESS_TYPES = [
  { id: "ecommerce", label: "E-commerce & retail", desc: "Receipts, shipping updates, promotions", icon: ShoppingBag },
  { id: "saas", label: "SaaS or app", desc: "Transactional email from your product via API", icon: AppWindow },
  { id: "agency", label: "Agency — I send for clients", desc: "Each client gets their own sending domain", icon: Briefcase },
  { id: "newsletter", label: "Newsletter & media", desc: "Editions, digests, and subscriber growth", icon: Newspaper },
  { id: "community", label: "Community & nonprofit", desc: "Member updates, events, and appeals", icon: HeartHandshake },
  { id: "other", label: "Something else", desc: "Tell us in a word or two", icon: Sparkles },
] as const;

const PROVIDERS = [
  { id: "sendgrid", label: "SendGrid" },
  { id: "mailgun", label: "Mailgun" },
  { id: "postmark", label: "Postmark" },
  { id: "mailchimp", label: "Mailchimp" },
  { id: "smtp", label: "In-house / SMTP" },
  { id: "none", label: "Just starting out" },
] as const;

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
}: {
  orgName: string;
  userName: string;
  /** Step 4's "confirm your address first" note, when sending is limited. */
  sendNote?: FirstSendNote | null;
  /** Bring-your-own-provider is on for this org (beta). */
  byoAvailable?: boolean;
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

  // Step 3 — how they send today
  const [provider, setProvider] = useState<string | null>(null);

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

  // ORDER IS THE ARGUMENT. This wizard used to end on "Pick your plan", which
  // handed a brand-new account straight to /billing/transactional — a
  // monetisation gate placed *before* a single delivered message. Three screens
  // of configuration and a checkout, with no evidence that any of it works.
  //
  // `docs/design/00-PHILOSOPHY.md` §8 sets hour one: send one real email and
  // watch the line complete. So the terminal step is now the send, and the plan
  // pitch is still here, still pre-filling per-wing pricing — but reached by
  // choice, from a person who has already seen the product do its job.
  const steps = ["Your business", "What you do", "How you send", "Send your first email"];

  return (
    <div>
      {/* Progress. The fifth segment exists only while the optional plan step is
          open — otherwise the last label would name a scene nobody is looking at. */}
      <div className={cn("mx-auto mb-10 flex items-center gap-2", step === 0 ? "max-w-5xl" : "max-w-2xl")}>
        {(step === 4 ? [...steps, "Size your plan"] : steps).map((label, i) => (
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
            address. We add it to those footers for you. Receipts and sign-in links don&apos;t need
            it, so the address can wait and you can add it later under Settings → Sending.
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
              <select
                id="ob-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                required
                className="h-10 w-full rounded-xl border border-input bg-card px-3 text-sm focus:outline-none focus:ring-4 focus:ring-ring/15 focus:border-ring"
              >
                <option value="" disabled>
                  Select your country
                </option>
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
              Shown only in the footer of marketing and sales emails — never sold, never shared.
              Transactional mail is exempt.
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
            Pick all that apply — this shapes which parts of rootmail we put front and center for
            you. Nothing is locked away either way.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-2">
            {BUSINESS_TYPES.map((t) => {
              const active = types.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggleType(t.id)}
                  className={cn(
                    "flex items-start gap-3 rounded-lg border p-4 text-left transition-colors",
                    active ? "border-primary bg-primary/5" : "hover:border-muted-foreground/40",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-lg",
                      active ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground",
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
            <Button type="button" variant="ghost" onClick={() => setStep(0)}>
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
          <h1 className="text-2xl font-semibold tracking-tight">How do you send email today?</h1>
          <p className="mt-2 text-muted-foreground">
            If you&apos;re moving from another provider, we&apos;ll import your contacts and
            suppression list from their export — your sender reputation moves with you.
          </p>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {PROVIDERS.map((p) => {
              const active = provider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProvider(p.id)}
                  className={cn(
                    "rounded-lg border p-4 text-left font-medium transition-colors",
                    active ? "border-primary bg-primary/5" : "hover:border-muted-foreground/40",
                  )}
                >
                  <span className="flex items-center justify-between">
                    {p.label}
                    {active ? <Check className="size-4 text-brass-text" /> : null}
                  </span>
                </button>
              );
            })}
          </div>

          {byoAvailable && provider && provider !== "none" ? (
            <p className="mt-4 text-sm text-muted-foreground">
              You can send through your own Amazon SES or Mailgun account instead of the beta&apos;s
              shared one — no daily cap, any recipient. Set it up in Settings → Sending.
            </p>
          ) : null}
          {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}
          <div className="mt-8 flex items-center justify-between">
            <Button type="button" variant="ghost" onClick={() => setStep(1)}>
              <ArrowLeft className="size-4" /> Back
            </Button>
            <Button type="button" disabled={!provider || pending} onClick={finishProfile}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Continue <ArrowRight className="size-4" />
            </Button>
          </div>
        </section>
      ) : null}

      {step === 3 ? <FirstSend router={router} onSizePlan={() => setStep(4)} note={sendNote} /> : null}

      {step === 4 ? <VolumePitch types={types} router={router} onBack={() => setStep(3)} /> : null}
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
}: {
  router: ReturnType<typeof useRouter>;
  onSizePlan: () => void;
  note: FirstSendNote | null;
}) {
  return (
    <section className="mx-auto max-w-2xl">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">
          Now send one, and watch it land.
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Send an email to your own address. It goes out on the real path — the real provider,
          the real record — and you will watch this line fill in as each step is confirmed.
          It takes about two minutes, and it is the only thing that proves the rest of the
          setup was worth doing.
        </p>
      </div>

      {note ? (
        <aside
          aria-label="Before you send"
          className="mt-6 rounded border-[0.5px] border-rule bg-card px-4 py-3 text-sm"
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

      <div className="mt-8 rounded border-[0.5px] border-rule bg-card p-6">
        <div className="flex justify-center">
          <Line stations={FIRST_SEND_STATIONS} scale="page" label="Your first message has not been sent yet" />
        </div>
        <dl className="mt-6 grid gap-3 border-t border-rule pt-4 text-xs sm:grid-cols-2">
          <div className="flex items-start gap-2.5">
            <span
              aria-hidden
              className="mt-1 size-2 shrink-0 rounded-full bg-witnessed"
            />
            <div>
              <dt className="font-medium">A filled station is one we witnessed</dt>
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
              <dt className="font-medium">A hollow one is inferred</dt>
              <dd className="text-muted-foreground">
                An open is a tracking pixel firing, and mail clients pre-load images. We draw
                the difference rather than hide it.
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
            Size my plan first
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
          Free covers 3,000 sends and 500 contacts a month. Nothing to pay to send this one.
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Step 5 — size the account: three volume questions -> a per-wing recommendation.
// Pricing is per wing (transactional = send blocks, marketing = contacts), so the
// pitch asks for the numbers that actually size each wing and hands off to the
// pricing page with them pre-filled.

const BLOCK_SIZE = 25_000;
const FREE_TX_SENDS = 3_000;

function VolumePitch({
  types,
  router,
  onBack,
}: {
  types: string[];
  router: ReturnType<typeof useRouter>;
  onBack: () => void;
}) {
  const marketingFirst = types.some((t) => ["newsletter", "ecommerce", "community"].includes(t));
  const [emails, setEmails] = useState("");
  const [contacts, setContacts] = useState("");
  const [team, setTeam] = useState("");

  const e = Number(emails) || 0;
  const c = Number(contacts) || 0;
  const t = Number(team) || 1;
  const blocks = e > FREE_TX_SENDS ? Math.max(1, Math.ceil(e / BLOCK_SIZE)) : 0;

  const summary: string[] = [];
  summary.push(
    blocks > 0
      ? `Transactional: ${blocks} block${blocks === 1 ? "" : "s"} (${(blocks * BLOCK_SIZE).toLocaleString()} emails/mo)`
      : "Transactional: Free (3,000 emails/mo to start)",
  );
  summary.push(
    c > 500
      ? `Marketing: a bracket for ${c.toLocaleString()} contacts`
      : "Marketing: Free (up to 500 contacts)",
  );
  summary.push(t > 2 ? `Team: ${t} people — add ${t - 2} seat${t - 2 === 1 ? "" : "s"}` : "Team: 2 seats included, free");

  const handoff = () => {
    const q = new URLSearchParams();
    if (e) q.set("emails", String(e));
    if (c) q.set("contacts", String(c));
    if (t > 1) q.set("team", String(t));
    router.push(`/billing/transactional${q.size ? `?${q.toString()}` : ""}`);
  };

  return (
    <section className="mx-auto max-w-2xl">
      <div className="text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Size it to how you send</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          rootmail prices each side of email on its own axis, so scaling is never punished:
          transactional email by <span className="font-medium text-foreground">send volume</span> (blocks
          of 25,000), marketing by <span className="font-medium text-foreground">audience size</span> —
          a campaign to your whole audience is always included.
        </p>
      </div>

      <div className="mt-8 space-y-5">
        <div className="grid gap-2">
          <Label htmlFor="vol-emails">
            {marketingFirst ? "Product email you send per month (receipts, resets…)" : "Emails your product sends per month"}
          </Label>
          <Input
            id="vol-emails"
            type="number"
            min={0}
            inputMode="numeric"
            placeholder="e.g. 40000"
            value={emails}
            onChange={(ev) => setEmails(ev.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            First 3,000/mo are free; past that you buy blocks of 25,000 at volume rates.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="vol-contacts">Contacts you&apos;ll email (newsletters, promos)</Label>
          <Input
            id="vol-contacts"
            type="number"
            min={0}
            inputMode="numeric"
            placeholder="e.g. 5000"
            value={contacts}
            onChange={(ev) => setContacts(ev.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Marketing is priced by audience size — up to 500 contacts are free.
          </p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="vol-team">People on your team</Label>
          <Input
            id="vol-team"
            type="number"
            min={1}
            inputMode="numeric"
            placeholder="e.g. 4"
            value={team}
            onChange={(ev) => setTeam(ev.target.value)}
          />
        </div>
      </div>

      <div className="mt-6 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
        <p className="flex items-center gap-1.5 font-medium">
          <Rocket className="size-4 text-brass-text" /> Based on your answers
        </p>
        <ul className="mt-2 space-y-1 text-muted-foreground">
          {summary.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <Button type="button" size="lg" className="w-full sm:w-auto" onClick={handoff}>
          Size my Transactional plan <ArrowRight className="size-4" />
        </Button>
        <button
          type="button"
          className="text-sm font-medium text-muted-foreground underline hover:text-foreground"
          onClick={() => router.push("/")}
        >
          Start Free on everything
        </button>
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="size-4" /> Back to sending your first email
        </Button>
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
