import {
  clientCents,
  CLIENT_CENTS,
  CLIENTS_CEILING_CENTS,
  EMAIL_STEPS,
  emailCents,
  EMAILS_PER_BLOCK,
  EXTRA_EMAIL_CENTS_PER_1000,
  EXTRAS,
  type ExtraId,
  FREE_LIMITS,
  PAID,
  PEOPLE_STEPS,
  PEOPLE_UNIT,
  peopleCents,
  SELF_SERVE_MAX,
  YEARLY_FREE_MONTHS,
} from "@rootmail/core/pricing";

/**
 * The one price list (`@rootmail/core/pricing`) in the shape the website's
 * pages draw it: whole dollars, people in people. No price or amount is
 * written here. The words about each extra are the site's own.
 */
const dollars = (cents: number) => cents / 100;

const EXTRA_WORDS: { key: string; id: ExtraId; line: string; note?: string }[] = [
  { key: "address", id: "dedicated_ip", line: `Your own sending address, warmed by hand. Needs ${EXTRAS.dedicated_ip.minBlocks} blocks or more.`, note: "On sale once Amazon allows real sending" },
  { key: "sso", id: "sso_scim", line: "SSO and SCIM: sign in through your identity provider, and leavers lose access by themselves." },
  { key: "compliance", id: "compliance", line: "Bulk signed exports and automatic deletion rules. Proof of a single message stays free." },
  { key: "assistant", id: "assistant_pack", line: "Each question runs a paid AI model, so more of them cost a little." },
];

export const MODEL = {
  free: {
    emailsPerMonth: FREE_LIMITS.emails,
    emailsPerDay: FREE_LIMITS.emailsPerDay ?? 0,
    people: FREE_LIMITS.people,
    marketingEmailsPerMonth: FREE_LIMITS.marketingEmails,
    clients: FREE_LIMITS.clients,
    teamMembers: FREE_LIMITS.members,
    workspaces: FREE_LIMITS.workspaces,
    assistantQuestions: FREE_LIMITS.assistantQuestions,
  },
  paid: {
    marketingEmailsPerPerson: PAID.marketingEmailsPerPerson,
    clientsIncluded: PAID.clientsIncluded,
    assistantQuestions: PAID.assistantQuestions,
  },
  emails: {
    blockSize: EMAILS_PER_BLOCK,
    /** Each block is priced by its place in the order. */
    steps: EMAIL_STEPS.rootmail.map((s) => ({ upTo: s.upTo, price: dollars(s.cents) })),
    overagePer1000: dollars(EXTRA_EMAIL_CENTS_PER_1000),
  },
  people: {
    stepSize: PEOPLE_UNIT,
    steps: PEOPLE_STEPS.rootmail.map((s) => ({ upTo: s.upTo * PEOPLE_UNIT, per1000: dollars(s.cents) })),
    max: SELF_SERVE_MAX.people,
  },
  clients: { perClient: dollars(CLIENT_CENTS), cap: dollars(CLIENTS_CEILING_CENTS), max: SELF_SERVE_MAX.clients },
  extras: EXTRA_WORDS.map(({ key, id, line, note }) => ({ key, name: EXTRAS[id].name, price: dollars(EXTRAS[id].cents), line, note })),
  yearlyMonths: 12 - YEARLY_FREE_MONTHS,
  /** What an account really gets a day while Rootmail's provider limits sending. */
  beta: { newAccountPerDay: 3, testerPerDay: 12 },
  bigger: { emails: SELF_SERVE_MAX.blocks * EMAILS_PER_BLOCK, people: SELF_SERVE_MAX.people, clients: SELF_SERVE_MAX.clients },
};

export const fmt = (n: number) => n.toLocaleString("en-US");
export const usd = (n: number) => `$${Number.isInteger(n) ? fmt(n) : n.toFixed(2)}`;

const emailsPrice = (blocks: number, own: boolean) => dollars(emailCents(blocks, own ? "own" : "rootmail"));
const peoplePrice = (people: number, own: boolean) =>
  people <= MODEL.free.people ? 0 : dollars(peopleCents(people, own ? "own" : "rootmail"));
const clientsPrice = (clients: number) => dollars(clientCents(clients));

export type Bill = {
  paid: boolean;
  lines: { key: string; label: string; detail: string; amount: number }[];
  monthly: number;
  needsBlockForClients: boolean;
};

export function bill({ blocks, people, clients, own }: { blocks: number; people: number; clients: number; own: boolean }): Bill {
  const needsBlockForClients = clients > MODEL.free.clients && blocks === 0 && people <= MODEL.free.people;
  const b = needsBlockForClients ? 1 : blocks;
  const paid = b > 0 || people > MODEL.free.people;
  const lines: Bill["lines"] = [];
  lines.push({
    key: "emails",
    label: "Emails",
    detail: b ? `${fmt(b * MODEL.emails.blockSize)} a month · ${b} block${b > 1 ? "s" : ""}` : `${fmt(MODEL.free.emailsPerMonth)} a month, free`,
    amount: emailsPrice(b, own),
  });
  lines.push({
    key: "people",
    label: "People",
    detail: people > MODEL.free.people ? `${fmt(people)} you market to` : `${fmt(MODEL.free.people)}, free`,
    amount: peoplePrice(people, own),
  });
  lines.push({
    key: "clients",
    label: "Clients",
    detail: paid
      ? clients <= MODEL.paid.clientsIncluded
        ? `${fmt(clients)} of ${MODEL.paid.clientsIncluded} included`
        : `${fmt(clients)} · ${MODEL.paid.clientsIncluded} included${clientsPrice(clients) >= MODEL.clients.cap ? `, capped at ${usd(MODEL.clients.cap)}` : ""}`
      : `${fmt(clients)} of ${MODEL.free.clients} included`,
    amount: paid ? clientsPrice(clients) : 0,
  });
  return { paid, lines, monthly: lines.reduce((n, l) => n + l.amount, 0), needsBlockForClients };
}

/** The choices each slider snaps to: thumb-sized steps, not 1,000 positions. */
export const STOPS = {
  blocks: [0, 1, 2, 4, 8, 12, 20, 40, 80],
  people: [500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000],
  clients: [0, 1, 3, 10, 25, 50, 100, 250, 1000],
};
