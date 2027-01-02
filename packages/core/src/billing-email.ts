import { HOUSE_MUTED, type HouseHead, houseButton, houseEsc, houseMail, houseMeter, houseRows } from "./house-email";
import { purchasesOpen } from "./env";
import { lifecycleDashboardUrl } from "./lifecycle-email";
import { BILLING_RULES, type BillLine, extraEmailCents, FREE_LIMITS, formatUsd } from "./pricing";

// Emails about a plan. Every number comes from the account's own limits and the
// one price list, never from a plan name.

export interface LimitWarning {
  meter: "emails" | "marketing" | "people" | "spending";
  /** The mark that was reached, in percent. */
  mark: number;
  used: number;
  allowed: number;
  paid: boolean;
  /** Product mail carries on past the plan, as extra emails. */
  canPassEmails: boolean;
}

export interface PlanEmail {
  subject: string;
  text: string;
  html: string;
}

const n = (x: number) => x.toLocaleString("en-US");

/** `picture` draws, for the HTML, what `pictureText` says in the plain version. */
function mail(
  name: string | null,
  subject: string,
  head: HouseHead,
  lines: string[],
  action: { path: string; label: string },
  picture = "",
  pictureText: string[] = [],
): PlanEmail {
  const hi = name ? `Hi ${name},` : "Hi,";
  const href = action.path.startsWith("https://") ? action.path : `${lifecycleDashboardUrl()}${action.path}`;
  const [first = "", ...rest] = lines;
  const p = (l: string, style = "") => `<p${style ? ` style="${style}"` : ""}>${houseEsc(l)}</p>`;
  return {
    subject,
    text: [hi, first, ...pictureText, ...rest, `${action.label}: ${href}`].join("\n\n"),
    html: houseMail(
      p(hi) + p(first) + picture + `<p style="margin:22px 0">${houseButton(href, action.label)}</p>` + rest.map((l) => p(l, HOUSE_MUTED)).join(""),
      head,
    ),
  };
}

export function limitWarningEmail(name: string | null, w: LimitWarning): PlanEmail {
  const full = w.mark >= 100;
  // An email must not sell what can't be bought yet.
  const offer = (open: string, closed: string) => (purchasesOpen() ? open : closed);
  const CLOSED = "Paid plans aren't open yet.";
  switch (w.meter) {
    case "emails":
      return mail(
        name,
        full ? `You've used this month's ${n(w.allowed)} emails` : `${n(w.used)} of ${n(w.allowed)} emails used this month`,
        full ? { title: "This month's emails", accent: "are used up." } : { title: "You're sending", accent: "a lot this month." },
        [
          `You've sent ${n(w.used)} of the ${n(w.allowed)} emails in your plan this month.`,
          w.canPassEmails
            ? "Your mail keeps going. Emails past your plan are $0.40 per 1,000, up to your spending limit."
            : full
              ? `Sending has stopped until the 1st. ${offer("Adding a block of 25,000 starts it again right away.", CLOSED)}`
              : `Sending stops when they run out, until the 1st. ${offer("Adding a block of 25,000 keeps it going.", CLOSED)}`,
        ],
        { path: "/billing", label: "See your usage" },
        houseMeter({ used: w.used, allowed: w.allowed, unit: "emails" }),
      );
    case "spending":
      return mail(
        name,
        full ? "Your spending limit is reached and sending has stopped" : "You're close to your spending limit",
        full ? { title: "You've reached", accent: "your spending limit." } : { title: "You're close to", accent: "your spending limit." },
        [
          `You've sent ${n(w.used)} extra emails this month, which is ${formatUsd(extraEmailCents(w.used))}. Your limit covers ${n(w.allowed)}.`,
          full
            ? "Product mail has stopped. Raise the limit or add a block and it starts again right away."
            : "Product mail stops at the limit. Raise it, or add a block, which costs less for each email.",
        ],
        { path: "/billing#spending-limit", label: "Change your limit" },
        houseMeter({ used: w.used, allowed: w.allowed, unit: "extra emails" }),
      );
    case "marketing":
      return mail(
        name,
        full ? `You've used this month's ${n(w.allowed)} marketing emails` : `${n(w.used)} of ${n(w.allowed)} marketing emails used`,
        full ? { title: "This month's marketing emails", accent: "are used up." } : { title: "Your campaigns", accent: "are going out." },
        [
          `You've sent ${n(w.used)} of ${n(w.allowed)} marketing emails this month.`,
          full
            ? `New campaigns wait until the 1st${offer(", or until you move up in people", "")}. Receipts, resets and other product mail aren't affected.`
            : "A campaign that needs more than you have left is held before it starts, never half sent.",
        ],
        { path: "/billing", label: "See your usage" },
        houseMeter({ used: w.used, allowed: w.allowed, unit: "marketing emails" }),
      );
    case "people":
      return mail(
        name,
        full ? `You've reached ${n(w.allowed)} people` : `${n(w.used)} of ${n(w.allowed)} people`,
        full ? { title: "Your audience", accent: "has outgrown your plan." } : { title: "Your audience", accent: "is growing." },
        [
          `You have ${n(w.used)} people and ${w.paid ? "your plan covers" : "Free covers"} ${n(w.allowed)}. Someone in several audiences counts once, and nobody who unsubscribed counts.`,
          full
            ? `Everyone new is still saved. Past this number, new campaigns wait until you ${offer("move up or remove some people.", "remove some people.")}`
            : `Past that number everyone new is still saved, and new campaigns wait until you ${offer("move up.", "remove some.")}`,
        ],
        { path: "/billing", label: "See your people" },
        houseMeter({ used: w.used, allowed: w.allowed, unit: "people" }),
      );
  }
}

const day = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const money = (cents: number, currency = "usd") =>
  currency.toLowerCase() === "usd" ? formatUsd(cents) : `${(cents / 100).toFixed(2)} ${currency.toUpperCase()}`;

export function receiptEmail(name: string | null, r: { cents: number; currency: string; invoiceUrl: string | null }): PlanEmail {
  return mail(
    name,
    `Your rootmail receipt for ${money(r.cents, r.currency)}`,
    { title: "Paid.", accent: "Thank you." },
    [`We received your payment of ${money(r.cents, r.currency)}.`],
    r.invoiceUrl ? { path: r.invoiceUrl, label: "See your invoice" } : { path: "/billing", label: "See your billing" },
  );
}

/** The first two of three. The third is `backToFreeEmail`. */
export function paymentFailedEmail(name: string | null, r: { notice: 1 | 2; freeOn: Date }): PlanEmail {
  return mail(
    name,
    r.notice === 1 ? "Your payment didn't go through" : `Your plan ends on ${day(r.freeOn)} unless we can take payment`,
    r.notice === 1
      ? { title: "Your payment", accent: "didn't go through." }
      : { title: "Your plan ends", accent: `on ${day(r.freeOn)}.` },
    [
      r.notice === 1
        ? "Your card was refused for your rootmail plan. Nothing has changed yet, and we'll keep trying the card."
        : "We still can't take payment for your rootmail plan. Everything keeps working until the date below.",
      `If it isn't paid by ${day(r.freeOn)}, your account moves to Free limits. Nothing is deleted, and paying brings it all back at once.`,
    ],
    { path: "/billing/card", label: "Update your card" },
  );
}

export function backToFreeEmail(
  name: string | null,
  r: { why: "late" | "ended"; clients: number; members: number },
): PlanEmail {
  const aside = [
    r.clients > 0 ? `${n(r.clients)} client${r.clients === 1 ? "" : "s"}` : null,
    r.members > 0 ? `${n(r.members)} team member${r.members === 1 ? "" : "s"}` : null,
  ].filter(Boolean);
  return mail(
    name,
    r.why === "late" ? "Your account is on Free limits now" : "Your account is on Free",
    { title: "You're on Free,", accent: r.why === "late" ? "for now." : "and everything is kept." },
    [
      r.why === "late"
        ? `We couldn't take payment for ${BILLING_RULES.paymentGraceDays} days, so your account is on Free limits: ${n(FREE_LIMITS.emails)} emails a month, ${FREE_LIMITS.clients} clients and ${FREE_LIMITS.members} people on the team.`
        : `Your paid plan has ended. Free gives you ${n(FREE_LIMITS.emails)} emails a month, ${FREE_LIMITS.clients} clients and ${FREE_LIMITS.members} people on the team.`,
      aside.length > 0
        ? `${aside.join(" and ")} ${r.clients + r.members === 1 ? "is" : "are"} paused. Nothing was deleted, and you can change which ones stay active.`
        : "Nothing was deleted.",
      ...(r.why === "late" ? ["Paying brings everything back at once."] : []),
    ],
    r.why === "late" ? { path: "/billing/card", label: "Update your card" } : { path: "/billing", label: "See your plan" },
  );
}

export function planChangedEmail(
  name: string | null,
  r: { lines: BillLine[]; cents: number; interval: "month" | "year"; startsOn: Date | null },
): PlanEmail {
  const total = `${formatUsd(r.cents)} a ${r.interval}`;
  return mail(
    name,
    r.startsOn ? `Your plan changes on ${day(r.startsOn)}` : `Your plan is now ${total}`,
    r.startsOn ? { title: "Your new plan starts", accent: `on ${day(r.startsOn)}.` } : { title: "Your new plan", accent: "is on." },
    [
      r.startsOn
        ? `From ${day(r.startsOn)} you'll pay ${total}. Until then everything stays as it is, and you can undo this any time.`
        : `Your new plan is on, at ${total}.`,
    ],
    { path: "/billing", label: "See your plan" },
    houseRows([
      ...r.lines.map((l) => ({ label: l.label, detail: l.detail, value: formatUsd(l.cents) })),
      { label: `Every ${r.interval}`, value: formatUsd(r.cents), strong: true },
    ]),
    [r.lines.map((l) => `${l.label} (${l.detail}): ${formatUsd(l.cents)}`).join("\n")],
  );
}

export function planEndingEmail(name: string | null, r: { endsOn: Date }): PlanEmail {
  return mail(
    name,
    `Your plan ends on ${day(r.endsOn)}`,
    { title: "Your plan ends", accent: `on ${day(r.endsOn)}.` },
    [
      `You cancelled your paid plan. You keep everything you paid for until ${day(r.endsOn)}, then your account moves to Free. Nothing is deleted.`,
      "Changed your mind? You can keep the plan any time before then.",
    ],
    { path: "/billing", label: "Keep my plan" },
  );
}
