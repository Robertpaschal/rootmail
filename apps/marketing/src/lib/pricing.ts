// Live pricing for the marketing site. No backend deps — it fetches the API's
// PUBLIC pricing catalog over HTTP, server-side, so admin edits and sales show
// here too. Falls back to a baked snapshot of the same model if the API is
// unreachable (marketing never hard-depends on the backend being up).
const API_URL = process.env.ROOTMAIL_API_URL ?? "http://localhost:4000";

export interface PublicTier {
  id: string;
  wing: "transactional" | "marketing" | "platform";
  name: string;
  rank: number;
  price_monthly: number | null;
  price_yearly: number | null;
  ai_credits: number;
  features: string[];
  included_sends: number | null;
  block_size: number | null;
  allow_overage: boolean;
  overage_per_1000: number;
  included_contacts: number | null;
  per_thousand_cents: number | null;
  sends_per_contact: number | null;
  daily_per_contact: number | null;
  included_audiences: number | null;
  seats: number | null;
  workspace_limit: number | null;
}

export interface PublicAddon {
  id: string;
  name: string;
  unit: string;
  unit_note: string;
  max: number | null;
  group: string;
  description: string;
  unit_amount: number;
  unit_amount_yearly: number;
  sale_percent_off: number | null;
  sale_price: number | null;
  sale_ends_at: string | null;
}

export interface PublicPricing {
  yearly_months_free: number;
  wings: {
    transactional: {
      free_sends: number;
      block_size: number;
      max_blocks: number;
      brackets: { up_to_blocks: number; per_block: number }[];
      tiers: PublicTier[];
    };
    marketing: {
      free_contacts: number;
      contact_steps: number[];
      max_contacts: number;
      tiers: PublicTier[];
    };
  };
  addons: PublicAddon[];
  /**
   * The closed-beta send cap, served from the same env the API ENFORCES it from.
   *
   * The tiers above describe pricing as we open up; they are not what anyone can
   * send today. A pricing page that shows a calculator running to millions of
   * messages a month, while every real account is held to a handful a day, is
   * making a promise we are not currently keeping — to prospects, and to our
   * email provider, who reads this page too.
   */
  beta?: { active: boolean; daily_send_cap: number; open_try?: boolean; open_try_daily_send_cap?: number };
}

// Baked snapshot of the live model (packages/core constants) — the offline
// fallback. Keep the NUMBERS in step when core pricing changes.
export const FALLBACK_PRICING: PublicPricing = {
  yearly_months_free: 2,
  // Conservative offline default: if we cannot reach the API we would rather
  // under-promise than render the tiers as if they were available today.
  beta: { active: true, daily_send_cap: 12, open_try: true, open_try_daily_send_cap: 3 },
  wings: {
    transactional: {
      free_sends: 3_000,
      block_size: 25_000,
      max_blocks: 80,
      brackets: [
        { up_to_blocks: 4, per_block: 8 },
        { up_to_blocks: 20, per_block: 7 },
        { up_to_blocks: 80, per_block: 6 },
      ],
      tiers: [txBlocksTier()],
    },
    marketing: {
      free_contacts: 500,
      contact_steps: [500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000],
      max_contacts: 250_000,
      tiers: [
        mkTier("mk_starter", "Starter", 1, 1200, 12, 1, 3),
        mkTier("mk_growth", "Growth", 2, 1800, 20, 2, 10),
        mkTier("mk_pro", "Pro", 3, 2800, 40, 4, 50),
      ],
    },
  },
  addons: [
    fbAddon("extra_seat", "Team seat", "seat", 8, "One more teammate who can sign in and work in rootmail."),
    fbAddon("workspace_pack", "Workspace", "workspace", 10, "A separate space per product or brand."),
    fbAddon("ai_credit_pack", "AI credits", "pack of 100", 5, "100 more AI assistant actions each month."),
    fbAddon("subtenant_pack", "Client sending domain", "client domain", 2, "Send on behalf of a client from their own verified domain."),
    fbAddon("dedicated_ip", "Dedicated IP", "dedicated IP", 30, "Your own sending IP, used only for your mail. It still sends through our one provider account and its suppression list."),
    fbAddon("custom_roles", "Custom team roles", "workspace", 15, "Roles that scope exactly what each teammate can do."),
    fbAddon("sso_scim", "SAML SSO + SCIM", "organization", 40, "Sign-in through your identity provider; leavers lose access automatically."),
    fbAddon("proof_exports", "Proof & compliance exports", "organization", 25, "Signed exports of exactly what you sent, that anyone can verify independently."),
    // Keep this list in step with ADD_ONS in packages/core: it is what the public
    // pricing page shows when the live catalog is unreachable, so anything stale
    // here is a price we'd advertise and not honour. Data residency was retired
    // (sellable:false) and must NOT reappear via this fallback.
    fbAddon("contact_pack", "Contact pack", "pack of 500 contacts", 16, "Room for 500 more contacts without changing your plan."),
    fbAddon("audience_pack", "Audience pack", "pack of 5 audiences", 12, "Room for 5 more audiences without changing your plan."),
  ],
};

function txBlocksTier(): PublicTier {
  return {
    id: "tx_blocks",
    wing: "transactional",
    name: "Send blocks",
    rank: 1,
    price_monthly: 8,
    price_yearly: 80,
    ai_credits: 0,
    features: [],
    included_sends: 0,
    block_size: 25_000,
    allow_overage: true,
    overage_per_1000: 0.4,
    included_contacts: null,
    per_thousand_cents: null,
    sends_per_contact: null,
    daily_per_contact: null,
    included_audiences: null,
    seats: null,
    workspace_limit: null,
  };
}

function mkTier(
  id: string,
  name: string,
  rank: number,
  perThousandCents: number,
  sendsPerContact: number,
  dailyPerContact: number,
  audiences: number,
): PublicTier {
  return {
    id,
    wing: "marketing",
    name,
    rank,
    price_monthly: null,
    price_yearly: null,
    ai_credits: 0,
    features: [],
    included_sends: null,
    block_size: null,
    allow_overage: false,
    overage_per_1000: 0,
    included_contacts: null,
    per_thousand_cents: perThousandCents,
    sends_per_contact: sendsPerContact,
    daily_per_contact: dailyPerContact,
    included_audiences: audiences,
    seats: null,
    workspace_limit: null,
  };
}

function fbAddon(id: string, name: string, unit: string, amount: number, description: string): PublicAddon {
  return {
    id,
    name,
    unit,
    unit_note: `priced per ${unit}`,
    max: null,
    group: "platform",
    description,
    unit_amount: amount,
    unit_amount_yearly: amount * 10,
    sale_percent_off: null,
    sale_price: null,
    sale_ends_at: null,
  };
}

/** The live public catalog, or the baked fallback. Cached ~60s (ISR). */
export async function getPublicPricing(): Promise<PublicPricing> {
  try {
    const res = await fetch(new URL("/v1/pricing", API_URL), { next: { revalidate: 60 } });
    if (!res.ok) return FALLBACK_PRICING;
    const json = (await res.json()) as Partial<PublicPricing>;
    if (!json.wings || !json.addons) return FALLBACK_PRICING;
    return {
      yearly_months_free: json.yearly_months_free ?? 2,
      wings: json.wings,
      addons: json.addons,
      beta: json.beta,
    };
  } catch {
    return FALLBACK_PRICING;
  }
}
