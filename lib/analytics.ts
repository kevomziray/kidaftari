import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Product events. Deliberately a small, fixed vocabulary so the admin funnel can
 * be read without interpretation, and never carries customer data.
 */
export type AnalyticsEventName =
  | "signup"
  | "customer_limit_hit"
  | "sms_credits_empty"
  | "plans_viewed"
  | "upgrade_clicked"
  | "payment_started"
  | "payment_confirmed";

export async function track(
  event: AnalyticsEventName,
  input: {
    businessId?: string | null;
    userId?: string | null;
    metadata?: Record<string, unknown>;
  } = {},
) {
  try {
    await prisma.analyticsEvent.create({
      data: {
        event,
        businessId: input.businessId ?? null,
        userId: input.userId ?? null,
        metadata: input.metadata ? (input.metadata as object) : undefined,
      },
    });
  } catch (error) {
    // Analytics must never break the action being measured.
    console.error("Analytics event failed", event, error);
  }
}

export async function funnelCounts(days = 30) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const rows = await prisma.analyticsEvent.groupBy({
    by: ["event"],
    where: { createdAt: { gte: since } },
    _count: { _all: true },
  });
  return Object.fromEntries(rows.map((row) => [row.event, row._count._all])) as Record<
    string,
    number
  >;
}
