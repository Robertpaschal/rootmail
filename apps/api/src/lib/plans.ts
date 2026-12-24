import {
  ADD_ON_IDS,
  ADD_ONS,
  type AddOnId,
  AI_CREDITS,
  BASE_AI_CREDITS,
  PLAN_IDS,
  PLANS,
  type PlanDef,
  type PlanFeature,
  type PlanId,
} from "@rootmail/core";
import { eq } from "drizzle-orm";
import {
  type Addon,
  addons as addonsTable,
  type CustomPlan,
  customPlans as customPlansTable,
  db,
  orgAddons as orgAddonsTable,
  type Plan,
  plans as plansTable,
} from "@rootmail/db";
import { synthesizePlan, unmetered, type WingOrg } from "./wings";

/** An org's current add-on quantities (only those > 0). Shared by AI-credit,
 * feature-gate, and billing resolution — add-ons are wing-agnostic now. */
export async function orgAddonQuantities(orgId: string): Promise<Partial<Record<AddOnId, number>>> {
  const rows = await db
    .select({ addonId: orgAddonsTable.addonId, quantity: orgAddonsTable.quantity })
    .from(orgAddonsTable)
    .where(eq(orgAddonsTable.organizationId, orgId));
  const out: Partial<Record<AddOnId, number>> = {};
  for (const r of rows) if (r.quantity > 0) out[r.addonId as AddOnId] = r.quantity;
  return out;
}

// Admin-editable plan economics live in the `plans` table. Reads happen on every
// send (quota), so we keep a small in-memory cache refreshed on boot, on a short
// TTL, and right after an admin edit. Anything missing falls back to the PLANS
// constants, so the app is never wedged by an empty/unreachable plans table.

const TTL_MS = 30_000;
let planCache: Record<PlanId, PlanDef> = { ...PLANS };
let aiCache: Record<PlanId, number> = { ...AI_CREDITS };
let stripePriceCache: Partial<Record<PlanId, { month: string | null; year: string | null }>> = {};
let trialCache: Partial<Record<PlanId, number>> = {};
export interface PlanSale {
  percentOff: number;
  endsAt: Date | null;
  couponId: string | null;
}
let saleCache: Partial<Record<PlanId, PlanSale>> = {};
let loadedAt = 0;

export interface AddOnInfo {
  id: AddOnId;
  name: string;
  description: string;
  unit: string;
  unitAmount: number; // monthly USD per unit
  grant: number;
  active: boolean;
  stripePriceId: string | null;
  stripePriceYearId: string | null; // yearly (10× monthly) — rides yearly wing checkouts
  // Public sale (like plans): a % off + a discounted Stripe "sale price" used
  // while active. null = no sale.
  salePercentOff: number | null;
  saleEndsAt: Date | null;
  saleStripePriceId: string | null;
}

function addonFallback(): Record<AddOnId, AddOnInfo> {
  const out = {} as Record<AddOnId, AddOnInfo>;
  for (const id of ADD_ON_IDS) {
    const a = ADD_ONS[id];
    out[id] = {
      id,
      name: a.name,
      description: a.description,
      unit: a.unit,
      unitAmount: a.defaultUnitAmount,
      grant: a.grant,
      active: true,
      stripePriceId: null,
      stripePriceYearId: null,
      salePercentOff: null,
      saleEndsAt: null,
      saleStripePriceId: null,
    };
  }
  return out;
}

let addonCache: Record<AddOnId, AddOnInfo> = addonFallback();

// Per-org bespoke enterprise plans, keyed by organization id. Only ACTIVE plans
// are cached; an org with one runs on enterprise features but these economics.
let customPlanCache = new Map<string, { def: PlanDef; aiCredits: number }>();

function toCustomDef(cp: CustomPlan): { def: PlanDef; aiCredits: number } {
  return {
    def: {
      id: "enterprise", // inherit enterprise's feature unlocks
      name: cp.name,
      price: cp.priceCents / 100,
      monthlyQuota: cp.monthlyQuota,
      allowOverage: cp.allowOverage,
      overagePer1000: cp.overagePer1000Cents / 100,
      includedSubTenants: cp.includedSubTenants,
      seats: cp.seats,
      // Custom plans are bespoke enterprise deals → unlimited workspaces, like
      // the enterprise tier they inherit features from.
      workspaceLimit: -1,
      features: PLANS.enterprise.features,
    },
    aiCredits: cp.aiCredits,
  };
}

function toAddonInfo(r: Addon): AddOnInfo {
  return {
    id: r.id as AddOnId,
    name: r.name,
    description: r.description,
    unit: r.unit,
    unitAmount: r.unitAmount,
    grant: r.grant,
    active: r.active,
    stripePriceId: r.stripePriceId,
    stripePriceYearId: r.stripePriceYearId,
    salePercentOff: r.salePercentOff,
    saleEndsAt: r.saleEndsAt,
    saleStripePriceId: r.saleStripePriceId,
  };
}

function toDef(r: Plan): PlanDef {
  return {
    id: r.id,
    name: r.name,
    price: r.price,
    monthlyQuota: r.monthlyQuota,
    allowOverage: r.allowOverage,
    overagePer1000: r.overagePer1000Cents / 100,
    includedSubTenants: r.includedSubTenants,
    seats: r.seats,
    workspaceLimit: r.workspaceLimit,
    features: r.features as PlanFeature[],
  };
}

/** Reload the plan cache from the DB. Best-effort: keeps the last good cache on error. */
export async function refreshPlanCache(): Promise<void> {
  try {
    const rows = await db.select().from(plansTable);
    if (rows.length > 0) {
      const p = { ...PLANS };
      const ai = { ...AI_CREDITS };
      const sp: Partial<Record<PlanId, { month: string | null; year: string | null }>> = {};
      const tr: Partial<Record<PlanId, number>> = {};
      const sl: Partial<Record<PlanId, PlanSale>> = {};
      for (const r of rows) {
        if ((PLAN_IDS as readonly string[]).includes(r.id)) {
          p[r.id as PlanId] = toDef(r);
          ai[r.id as PlanId] = r.aiCredits;
          sp[r.id as PlanId] = { month: r.stripePriceMonthId, year: r.stripePriceYearId };
          tr[r.id as PlanId] = r.trialDays;
          sl[r.id as PlanId] = {
            percentOff: r.salePercentOff ?? 0,
            endsAt: r.saleEndsAt,
            couponId: r.saleStripeCouponId,
          };
        }
      }
      planCache = p;
      aiCache = ai;
      stripePriceCache = sp;
      trialCache = tr;
      saleCache = sl;
    }

    const addonRows = await db.select().from(addonsTable);
    if (addonRows.length > 0) {
      const ac = addonFallback();
      for (const r of addonRows) {
        if ((ADD_ON_IDS as readonly string[]).includes(r.id)) ac[r.id as AddOnId] = toAddonInfo(r);
      }
      addonCache = ac;
    }

    const customRows = await db
      .select()
      .from(customPlansTable)
      .where(eq(customPlansTable.active, true));
    const cp = new Map<string, { def: PlanDef; aiCredits: number }>();
    for (const r of customRows) cp.set(r.organizationId, toCustomDef(r));
    customPlanCache = cp;

    loadedAt = Date.now();
  } catch {
    /* keep the last good cache (or constants) */
  }
}

function maybeRefresh(): void {
  if (Date.now() - loadedAt > TTL_MS) void refreshPlanCache();
}

/** Plan definition for a plan id (cached, DB-backed, constant fallback). */
export function getPlan(planId: PlanId): PlanDef {
  maybeRefresh();
  return planCache[planId] ?? PLANS.free;
}

/**
 * Effective plan economics for an org — a per-org custom (enterprise) plan wins
 * over the standard tier, otherwise the tier's catalog definition. This is the
 * single hot-path resolver: quota, overage, seats, and sub-tenant limits all flow
 * through it, so a custom plan is enforced exactly as it was sold.
 */
export function planForOrg(org: WingOrg & { id: string }): PlanDef {
  maybeRefresh();
  // Bespoke enterprise deals (admin-provisioned custom plans) override; everyone
  // else resolves from their three wings — the only pricing model.
  const custom = customPlanCache.get(org.id);
  return custom ? custom.def : synthesizePlan(org);
}

/** Effective monthly AI credits for an org: a custom plan wins (−1 = unlimited);
 * otherwise the org-level base + any `ai_credit_pack` add-ons (carried across both
 * wings — AI is not a per-tier grant). Async because it reads the org's add-ons. */
export async function aiCreditsForOrg(org: WingOrg & { id: string }): Promise<number> {
  maybeRefresh();
  const custom = customPlanCache.get(org.id);
  if (custom) return custom.aiCredits;
  const qty = await orgAddonQuantities(org.id);
  const packs = qty.ai_credit_pack ?? 0;
  return BASE_AI_CREDITS + packs * ADD_ONS.ai_credit_pack.grant;
}

/**
 * Effective included live workspaces for an org (custom plan wins; -1 = unlimited).
 *
 * ONE for rootmail's own account, deliberately — and this is the one limit that
 * does NOT lift with the internal flag. Not being a customer removes the
 * BILLING relationship, not the need for the account to have a defined shape.
 * We reach our customers from one place; a second live workspace would only
 * split that audience and give us two half-answers to "who have we emailed?".
 * A limit we chose is not a paywall.
 */
export function workspaceLimitForOrg(org: WingOrg & { id: string }): number {
  // Deliberately NOT `unmetered()`. The one-workspace rule is a choice we made
  // for OURSELVES (one place we reach customers from), not an entitlement — so
  // a beta tester must not inherit it. They get the unlimited end of the deal.
  if (org.isInternal) return 1;
  if (org.isBeta) return -1;
  return planForOrg(org).workspaceLimit;
}

/**
 * Client domains an org may add before any purchased pack (-1 = unlimited).
 *
 * Beta testers and rootmail's own account are not on a plan, so the plan's
 * number says nothing about them. The feature gate already lets them in; reading
 * the plan here refused their first client with "your 0 sub-tenant limit".
 */
export function clientDomainLimitForOrg(org: WingOrg): number {
  if (unmetered(org)) return -1;
  return getPlan(org.plan).includedSubTenants;
}

/** Admin-synced Stripe price ids for a plan, if any (else null → use env). */
export function getStripePrices(planId: PlanId): { month: string | null; year: string | null } | undefined {
  maybeRefresh();
  return stripePriceCache[planId];
}

/** Free-trial length in days for a plan's checkout (0 = no trial). */
export function getTrialDays(planId: PlanId): number {
  maybeRefresh();
  return trialCache[planId] ?? 0;
}

/** Current sale for a plan, if any (percentOff 0 = no sale). */
export function getSale(planId: PlanId): PlanSale | undefined {
  maybeRefresh();
  return saleCache[planId];
}

/** Add-on definition (cached, DB-backed, constant fallback). */
export function getAddon(id: AddOnId): AddOnInfo {
  maybeRefresh();
  return addonCache[id] ?? addonFallback()[id];
}

/** All add-ons in catalog order. */
export function listAddons(): AddOnInfo[] {
  maybeRefresh();
  return ADD_ON_IDS.map((id) => addonCache[id]);
}

/** Included monthly AI credits for a plan (-1 = unlimited). */
export function getAiCredits(planId: PlanId): number {
  maybeRefresh();
  return aiCache[planId] ?? 0;
}

/** All plans in tier order. */
export function listPlans(): PlanDef[] {
  maybeRefresh();
  return PLAN_IDS.map((id) => planCache[id] ?? PLANS[id]);
}
