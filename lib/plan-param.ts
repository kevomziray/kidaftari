import { PLANS, type PlanId } from "@/lib/plans";

/**
 * Reads a plan identifier from a URL query value. Unknown or missing values
 * return null so the caller can fall back to the normal registration flow.
 */
export function parsePlanParam(value: string | string[] | undefined | null): PlanId | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  const ids = Object.keys(PLANS) as PlanId[];
  return ids.find((id) => id.toLowerCase() === key) ?? null;
}

export function planParamValue(plan: PlanId) {
  return plan.toLowerCase();
}
