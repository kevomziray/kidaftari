import { PLANS, type PlanId } from "@/lib/plans";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Monthly-equivalent value of a business's active paid plan. Annual terms are
 * inferred when the next renewal is more than 45 days away because the core
 * business record does not store a billing cycle; this is labelled as an
 * estimate in the console.
 */
export function estimateMonthlyPlanValueTzs(
  plan: PlanId,
  planRenewsAt: Date | null,
  now: Date,
): number {
  const definition = PLANS[plan];
  if (definition.priceTzs === 0) return 0;
  const likelyAnnual =
    planRenewsAt !== null && planRenewsAt.getTime() - now.getTime() > 45 * DAY_MS;
  return likelyAnnual ? Math.round(definition.priceAnnualTzs / 12) : definition.priceTzs;
}

export function paidConversionRate(paidBusinesses: number, totalBusinesses: number): number | null {
  if (totalBusinesses <= 0) return null;
  return paidBusinesses / totalBusinesses;
}

export function smsDeliveryRate(delivered: number, sent: number, failed: number): number | null {
  const terminal = delivered + sent + failed;
  if (terminal <= 0) return null;
  return delivered / terminal;
}
