import type { PlanId } from "@/lib/plans";
import { PLANS } from "@/lib/plans";

export type PricingCopy = {
  pricing: {
    customers: (limit: number | null) => string;
    users: (limit: number) => string;
    sms: (count: number) => string;
    featureOne: string;
    featureTwo: string;
  };
};

/**
 * The bullet list for a pricing card, built from the same plan data the
 * billing engine uses. Rendering is left to the caller as <li> elements.
 */
export function planFeatureLines(copy: PricingCopy, plan: PlanId): string[] {
  const definition = PLANS[plan];
  return [
    copy.pricing.customers(definition.customerLimit),
    copy.pricing.users(definition.staffLimit),
    copy.pricing.sms(definition.smsIncluded),
    copy.pricing.featureOne,
    copy.pricing.featureTwo,
  ];
}
