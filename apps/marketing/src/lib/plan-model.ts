/**
 * The approved plan model (Notion: Rootmail docs, "6. Plans, prices, limits
 * and billing", approved 24 Dec 2026), as data. EVERY number the pricing page
 * shows comes from this one file, so the catalog the pricing task is building
 * can replace it without touching the layout: swap the values, or have this
 * module read the catalog. The values match packages/core/src/pricing.ts on
 * the pricing task's branch (claude/pricing-model); once that is merged this
 * file becomes a thin adapter over it.
 *
 * Nothing here is live billing. Paid plans aren't open; during the open beta
 * nobody pays, and the daily limits below are what an account really gets.
 */
export const MODEL = {
  free: {
    emailsPerMonth: 3000,
    emailsPerDay: 500,
    people: 500,
    marketingEmailsPerMonth: 1000,
    clients: 3,
    teamMembers: 2,
    workspaces: 1,
    assistantQuestions: 10,
  },
  paid: {
    marketingEmailsPerPerson: 15,
    clientsIncluded: 10,
    assistantQuestions: 10,
  },
  emails: {
    blockSize: 25000,
    /** Each block is priced by its place in the order. */
    steps: [
      { upTo: 4, price: 8 },
      { upTo: 20, price: 7 },
      { upTo: 80, price: 6 },
    ],
    overagePer1000: 0.4,
  },
  people: {
    stepSize: 1000,
    steps: [
      { upTo: 10000, per1000: 8 },
      { upTo: 50000, per1000: 5 },
      { upTo: 250000, per1000: 3.5 },
    ],
    max: 250000,
  },
  clients: { perClient: 1, cap: 40, max: 1000 },
  ownProvider: {
    emailsFactor: 0.5,
    people: [
      { upTo: 10000, per1000: 3 },
      { upTo: 250000, per1000: 1 },
    ],
  },
  extras: [
    { key: "address", name: "Dedicated sending address", price: 49, line: "Your own sending address, warmed by hand. Needs 4 blocks or more.", note: "On sale once Amazon allows real sending" },
    { key: "sso", name: "Company sign-in", price: 40, line: "SSO and SCIM: sign in through your identity provider, and leavers lose access by themselves." },
    { key: "compliance", name: "Compliance pack", price: 25, line: "Bulk signed exports and automatic deletion rules. Proof of a single message stays free." },
    { key: "assistant", name: "100 more assistant questions", price: 15, line: "Each question runs a paid AI model, so more of them cost a little." },
  ],
  yearlyMonths: 10,
  beta: { newAccountPerDay: 3, testerPerDay: 12 },
  bigger: { emails: 2000000, people: 250000, clients: 1000 },
} as const;

export const fmt = (n: number) => n.toLocaleString("en-US");
export const usd = (n: number) => `$${Number.isInteger(n) ? fmt(n) : n.toFixed(2)}`;

/** Price a number of email blocks, each by its place in the order. */
export function emailsPrice(blocks: number, own = false): number {
  let total = 0;
  for (let b = 1; b <= blocks; b++) {
    const step = MODEL.emails.steps.find((s) => b <= s.upTo) ?? MODEL.emails.steps[MODEL.emails.steps.length - 1];
    total += step.price;
  }
  return own ? total * MODEL.ownProvider.emailsFactor : total;
}

/** Price an audience of `people`, in steps of 1,000, each slice at its own rate. */
export function peoplePrice(people: number, own = false): number {
  if (people <= MODEL.free.people) return 0;
  const n = Math.ceil(people / MODEL.people.stepSize) * MODEL.people.stepSize;
  const steps = own ? MODEL.ownProvider.people : MODEL.people.steps;
  let total = 0;
  let from = 0;
  for (const s of steps) {
    const slice = Math.max(0, Math.min(n, s.upTo) - from);
    total += (slice / 1000) * s.per1000;
    from = s.upTo;
    if (n <= s.upTo) break;
  }
  return total;
}

/** Clients past the included ten, $1 each, never more than $40. */
export function clientsPrice(clients: number): number {
  return Math.min(MODEL.clients.cap, Math.max(0, clients - MODEL.paid.clientsIncluded) * MODEL.clients.perClient);
}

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
