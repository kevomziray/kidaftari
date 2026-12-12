/**
 * Commercial plans. Kept free of server-only imports so the public landing page
 * can render the same numbers the billing engine enforces.
 *
 * Sizing rationale: a typical shop keeps well under 30 creditors, so a generous
 * free tier removes the reason to pay. Free is a trial (5 customers, five
 * one-time SMS); Starter covers the ordinary shop; Pro covers busy shops; and
 * Enterprise exists for cooperatives and suppliers with many downstream shops.
 */
export type PlanId = "FREE" | "STARTER" | "PRO" | "ENTERPRISE";

export type PlanDefinition = {
  id: PlanId;
  name: string;
  priceTzs: number;
  /** Annual price: ten months for twelve. */
  priceAnnualTzs: number;
  /** Null means unlimited. */
  customerLimit: number | null;
  /** Granted every 30 days. Free has none; its credits are a one-time trial. */
  smsIncluded: number;
  /** Total logins for the shop: one owner plus cashiers. */
  staffLimit: number;
  summary: string;
};

export const PLANS: Record<PlanId, PlanDefinition> = {
  FREE: {
    id: "FREE",
    name: "Free",
    priceTzs: 0,
    priceAnnualTzs: 0,
    customerLimit: 5,
    smsIncluded: 0,
    staffLimit: 2,
    summary: "Try it with 5 customers and 5 SMS, then choose a plan.",
  },
  STARTER: {
    id: "STARTER",
    name: "Starter",
    priceTzs: 8_000,
    priceAnnualTzs: 80_000,
    customerLimit: 30,
    smsIncluded: 100,
    staffLimit: 10,
    summary: "Up to 30 customers and 100 SMS each month.",
  },
  PRO: {
    id: "PRO",
    name: "Pro",
    priceTzs: 17_200,
    priceAnnualTzs: 172_000,
    customerLimit: 200,
    smsIncluded: 300,
    staffLimit: 20,
    summary: "Up to 200 customers and 300 SMS each month.",
  },
  ENTERPRISE: {
    id: "ENTERPRISE",
    name: "Enterprise",
    priceTzs: 57_200,
    priceAnnualTzs: 572_000,
    customerLimit: null,
    smsIncluded: 1_000,
    staffLimit: 50,
    summary: "Unlimited customers and 1,000 SMS each month.",
  },
};

/** One-time credits granted at registration, so a new shop can feel a reminder. */
export const TRIAL_SMS_CREDITS = 5;

export const SMS_UNIT_PRICE_TZS = 25;

/** Larger bundles carry a better rate; every tier stays profitable at 16 cost. */
export const TOPUPS: readonly { credits: number; amountTzs: number }[] = [
  { credits: 100, amountTzs: 100 * SMS_UNIT_PRICE_TZS },
  { credits: 500, amountTzs: 11_500 },
  { credits: 1_000, amountTzs: 20_000 },
];
