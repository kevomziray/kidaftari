/**
 * Commercial plans. Kept free of server-only imports so the public landing page
 * can render the same numbers the billing engine enforces.
 */
export type PlanId = "FREE" | "STARTER" | "PRO";

export type PlanDefinition = {
  id: PlanId;
  name: string;
  priceTzs: number;
  /** Null means unlimited. */
  customerLimit: number | null;
  smsIncluded: number;
  summary: string;
};

export const PLANS: Record<PlanId, PlanDefinition> = {
  FREE: {
    id: "FREE",
    name: "Free",
    priceTzs: 0,
    customerLimit: 30,
    smsIncluded: 10,
    summary: "Up to 30 customers and 10 SMS each month.",
  },
  STARTER: {
    id: "STARTER",
    name: "Starter",
    priceTzs: 5_000,
    customerLimit: 300,
    smsIncluded: 100,
    summary: "Up to 300 customers and 100 SMS each month.",
  },
  PRO: {
    id: "PRO",
    name: "Pro",
    priceTzs: 15_000,
    customerLimit: null,
    smsIncluded: 500,
    summary: "Unlimited customers and 500 SMS each month.",
  },
};

export const SMS_UNIT_PRICE_TZS = 25;

export const TOPUPS: readonly { credits: number; amountTzs: number }[] = [
  { credits: 100, amountTzs: 100 * SMS_UNIT_PRICE_TZS },
  { credits: 500, amountTzs: 500 * SMS_UNIT_PRICE_TZS },
];
