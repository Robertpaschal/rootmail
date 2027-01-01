// The product changelog. The /changelog page shows admin-managed entries from the
// API merged with this static baseline — newest first, deduped, with the static
// array as the resilient fallback when the API is unreachable. To add a baseline
// entry, prepend an object here; staff publish live entries in apps/admin.

export type ChangeKind = "New" | "Improved" | "Fixed";

export interface ChangeItem {
  kind: ChangeKind;
  text: string;
}

export interface ChangelogEntry {
  /** ISO date, e.g. "2026-06-20". */
  date: string;
  /** Short headline for the release. */
  title: string;
  changes: ChangeItem[];
}

export const changelog: ChangelogEntry[] = [
  {
    date: "2027-01-02",
    title: "Anyone can carry your email, and the record stays yours",
    changes: [
      { kind: "New", text: "Send through Rootmail's setup, your own Amazon SES, Mailgun or mail server, or several at once. Pick it for each address and each client, and change your mind later: your people, replies and history stay where they are." },
      { kind: "New", text: "Mailgun reports back by itself. Bounces, complaints, opens and clicks arrive once you connect it." },
      { kind: "New", text: "Your whole record in one file: every person, email, event and reply. Free on every plan, and for one client too, to hand over when you part." },
      { kind: "New", text: "Send a test webhook, and send any delivery from the last seven days again." },
      { kind: "New", text: "Change a campaign's time or cancel it, schedule a single email, and read every list to its end with a cursor." },
      { kind: "Improved", text: "Bring people in from any tool's CSV. You match the columns first, every field is kept, and nobody who left comes back as active." },
      { kind: "Improved", text: "Rootmail says what's missing before a campaign goes out: a postal address, a name with nothing to put in it, a template that doesn't read." },
      { kind: "Improved", text: "The homepage, the developer site and the docs are written for both readers, and every request in the docs runs as printed." },
      { kind: "Fixed", text: "A client's bounces no longer count against your whole account, and a pause on your own mail can be lifted." },
      { kind: "Fixed", text: "You can reset a forgotten password, and a team invitation opens and lets the person in." },
      { kind: "Fixed", text: "The webhook check in the docs accepts real deliveries." },
      { kind: "Fixed", text: "Someone who signs up with a confirmation email we can't send yet is kept waiting, never lost and never added without confirming." },
    ],
  },
  {
    date: "2026-12-25",
    title: "Docs that read on a phone, and a footer that plays",
    changes: [
      { kind: "Improved", text: "Every code sample in the developer docs is now a curl request that works today, and the samples for sequences, imports and contacts match what the API accepts." },
      { kind: "Improved", text: "The docs read on a phone. Field tables stack, long responses open on a tap, and the docs map is a pill at the bottom of the screen." },
      { kind: "Improved", text: "On a phone, dashboard tables become stacked rows and every tab label fits." },
      { kind: "New", text: "Paper planes fly through the footer and land on the letters of rootmail. Tap one." },
    ],
  },
  {
    date: "2026-12-24",
    title: "One plan, priced by what you send",
    changes: [
      { kind: "New", text: "Free and Paid replace the old plans. You pay for the emails your product sends, the people you market to and the clients you send for. Every feature is on Free, and Free never expires. Paid plans open later, and nobody is charged during the beta." },
      { kind: "New", text: "Client domains are included: 3 on Free and 10 on Paid, then $1 a month each, never more than $40 in total." },
      { kind: "Improved", text: "Workspaces and team members aren't sold separately any more: 1 workspace and 2 members on Free, as many as you need on Paid. The workspace, seat and client packs and the Enterprise plan from June are gone. Paying yearly still costs 10 months." },
      { kind: "New", text: "The phone dashboard behaves like an app. Sheets drag down to close, and the tab bar follows your finger." },
      { kind: "Improved", text: "The developer home tells one email's story, from the send to the reply, with far less code on show." },
      { kind: "Fixed", text: "Beta testers can add client domains." },
    ],
  },
  {
    date: "2026-12-23",
    title: "Built for your phone",
    changes: [
      { kind: "Improved", text: "rootmail.io was rebuilt phone first, with scenes that play as you scroll and each section designed for the width it's read at." },
      { kind: "Improved", text: "Every dashboard page was redone, and the dashboard loads 40 to 60% lighter." },
      { kind: "Improved", text: "An empty page now shows what will arrive there, instead of a blank table." },
      { kind: "Fixed", text: "The beta seat count now counts only real testers." },
      { kind: "Fixed", text: "Link previews and slow phones saw \"Invite only\" while signup was open. The site now shows the real status from the first moment." },
    ],
  },
  {
    date: "2026-12-22",
    title: "A new look, everywhere",
    changes: [
      { kind: "New", text: "One design across rootmail.io, the dashboard, the developer site and the emails Rootmail sends you." },
      { kind: "New", text: "A homepage you can try from the first screen." },
      { kind: "New", text: "The dashboard menu is now Home, Inbox, Send, People and Results." },
      { kind: "New", text: "On a phone, the dashboard works like an app, with a glass tab bar and bottom sheets, and you can add it to your home screen." },
    ],
  },
  {
    date: "2026-06-29",
    title: "A sharper assistant, profiles, and support on tap",
    changes: [
      {
        kind: "Improved",
        text: "The AI assistant now names each conversation from what you actually asked, lets you rename any chat inline, and has a roomier composer that grows as you type, with clear send and keyboard hints.",
      },
      {
        kind: "New",
        text: "Make the account yours: set a display name and upload a profile picture in Settings → Profile, shown across the app.",
      },
      {
        kind: "New",
        text: "Reach a human without leaving the dashboard: “Contact support” sits right next to the assistant, so you can escalate whenever you want to.",
      },
    ],
  },
  {
    date: "2026-06-29",
    title: "Workspaces, and annual billing end to end",
    changes: [
      {
        kind: "New",
        text: "Multiple workspaces: keep each product or brand fully separate, with its own domains, contacts, and keys, and switch between them from the top bar. Plans include from 1 on Free up to unlimited on Enterprise, and a +5 workspace add-on tops up any plan.",
      },
      {
        kind: "New",
        text: "Rename or remove a workspace in place. Your sandbox and your last remaining live workspace are protected, so you can't lock yourself out.",
      },
      {
        kind: "Improved",
        text: "Annual billing now covers add-ons too. Pay yearly on seats, dedicated IPs, sub-tenant and workspace packs, and AI credits, with the same two months free as the plan.",
      },
      {
        kind: "Improved",
        text: "On an annual plan, sending over your monthly volume is still billed monthly as usage, so you keep the yearly discount without giving up pay-as-you-grow.",
      },
    ],
  },
  {
    date: "2026-06-24",
    title: "Deliverability you can act on",
    changes: [
      {
        kind: "New",
        text: "A 0–100 deliverability score, computed from your real sending outcomes, with the specific factors hurting it and concrete fixes, per workspace or per sub-tenant.",
      },
      {
        kind: "New",
        text: "Domain authentication guidance: see your SPF, DKIM, DMARC, and BIMI status at a glance, with the exact DNS record to publish to strengthen a weak setup.",
      },
      {
        kind: "Improved",
        text: "New sending domains now ship with a starter DMARC record in their setup instructions, so you start protected by default.",
      },
    ],
  },
  {
    date: "2026-06-18",
    title: "Move in from any provider",
    changes: [
      {
        kind: "New",
        text: "One-click import of your contacts and suppression list from a SendGrid, Postmark, or Mailgun export. Bounce, complaint and unsubscribe reasons are normalized and deduplicated so you keep your history.",
      },
      {
        kind: "Improved",
        text: "Imported contacts are deliberately not auto-enrolled into sequences, so a migration never surprises your audience with mail they didn't expect.",
      },
    ],
  },
  {
    date: "2026-06-12",
    title: "An assistant that does the work",
    changes: [
      {
        kind: "New",
        text: "The in-app AI assistant now builds (templates, lists, sequences, campaigns), operates (adds contacts, sends or schedules), and diagnoses. Ask “why did this bounce?” and it reads the audit trail and suppression list to explain the fix.",
      },
      {
        kind: "Improved",
        text: "The reason a message bounced is now saved on the message itself, so it shows up in the dashboard and the API, not just in the assistant.",
      },
    ],
  },
  {
    date: "2026-06-05",
    title: "See what's working",
    changes: [
      {
        kind: "New",
        text: "An engagement funnel (sent → delivered → opened → clicked) with open and click rates, a daily send trend, and your top-performing templates, in the dashboard and over the API.",
      },
      {
        kind: "New",
        text: "Audit-grade compliance exports: download an Ed25519-signed bundle of every message, content hash, and delivery trail in a date range, verifiable by anyone.",
      },
      {
        kind: "Fixed",
        text: "Open and click tracking now resolves correctly behind privacy proxies that pre-fetch links.",
      },
    ],
  },
  {
    date: "2026-05-28",
    title: "Reach your whole list",
    changes: [
      {
        kind: "New",
        text: "Build contact lists and send campaigns to all of them, or set up drip sequences with delays that automatically stop when someone replies.",
      },
      {
        kind: "New",
        text: "A shared inbox: inbound replies are parsed, threaded against the original message, and routed back to your team or your app via webhook.",
      },
      {
        kind: "Improved",
        text: "The no-code template editor gained a live preview and AI-assisted drafting.",
      },
    ],
  },
];

const API_URL = process.env.ROOTMAIL_API_URL ?? "http://localhost:4000";

/**
 * The changelog for the marketing page: admin-managed entries (from the API)
 * merged with the static baseline above, newest first. On-demand ISR — revalidated
 * by the `changelog` tag when staff publish (the API POSTs /api/revalidate), with a
 * long backstop. Falls back to the static baseline if the API is unreachable.
 */
export async function getPublicChangelog(): Promise<ChangelogEntry[]> {
  let live: ChangelogEntry[] = [];
  try {
    const res = await fetch(new URL("/v1/changelog", API_URL), {
      next: { revalidate: 3600, tags: ["changelog"] },
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: { title: string; date: string; changes: ChangeItem[] }[] };
      live = (json.data ?? []).map((e) => ({
        title: e.title,
        date: e.date.slice(0, 10), // normalize ISO datetime → YYYY-MM-DD
        changes: e.changes,
      }));
    }
  } catch {
    // API unreachable → static baseline below.
  }
  // The admin-managed entries are the source of truth once seeded; the static
  // baseline is the resilient fallback ONLY when the API returns nothing.
  const list = live.length > 0 ? live : changelog;
  return [...list].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
