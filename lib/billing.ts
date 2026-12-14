import "server-only";

import type { Plan, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { PLANS, type PlanId } from "@/lib/plans";
import { track } from "@/lib/analytics";
import { qualifyKredooPayment } from "@/lib/referrals/kredoo";

export { PLANS, SMS_UNIT_PRICE_TZS, TOPUPS, type PlanDefinition, type PlanId } from "@/lib/plans";

const RENEWAL_MS = 30 * 24 * 60 * 60 * 1000;

export function planOf(plan: PlanId | Plan) {
  return PLANS[plan] ?? PLANS.FREE;
}

/**
 * Grants the plan's monthly SMS allowance when the last grant is more than 30
 * days old. Called lazily before spending a credit, so no scheduler is needed.
 */
export async function ensureMonthlyCredits(businessId: string) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { plan: true, smsCredits: true, creditsRenewedAt: true },
  });
  if (!business) return null;
  if (Date.now() - business.creditsRenewedAt.getTime() < RENEWAL_MS) return business;

  return prisma.business.update({
    where: { id: businessId },
    data: {
      smsCredits: business.smsCredits + planOf(business.plan).smsIncluded,
      creditsRenewedAt: new Date(),
    },
    select: { plan: true, smsCredits: true, creditsRenewedAt: true },
  });
}

/** Atomically spends one SMS credit. Returns false when the wallet is empty. */
export async function consumeSmsCredit(tx: Prisma.TransactionClient, businessId: string) {
  const updated = await tx.business.updateMany({
    where: { id: businessId, smsCredits: { gt: 0 } },
    data: { smsCredits: { decrement: 1 } },
  });
  return updated.count === 1;
}

export async function refundSmsCredit(businessId: string) {
  await prisma.business.update({
    where: { id: businessId },
    data: { smsCredits: { increment: 1 } },
  });
}

export async function customerAllowance(businessId: string, plan: Plan) {
  const limit = planOf(plan).customerLimit;
  if (limit === null) return { used: 0, limit, allowed: true };
  const used = await prisma.customer.count({ where: { businessId, active: true } });
  return { used, limit, allowed: used < limit };
}

/** Seats cover the owner plus cashiers, matching how a shop actually staffs. */
export async function staffAllowance(businessId: string, plan: PlanId | Plan) {
  const limit = planOf(plan).staffLimit;
  const used = await prisma.user.count({ where: { businessId, active: true } });
  return { used, limit, allowed: used < limit };
}

export async function smsUsedThisMonth(businessId: string) {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  return prisma.smsMessage.count({ where: { businessId, createdAt: { gte: start } } });
}

export async function getBillingOverview(businessId: string) {
  const [business, customers, smsUsed, payments] = await Promise.all([
    prisma.business.findUniqueOrThrow({
      where: { id: businessId },
      select: { plan: true, smsCredits: true, planRenewsAt: true, creditsRenewedAt: true },
    }),
    prisma.customer.count({ where: { businessId, active: true } }),
    smsUsedThisMonth(businessId),
    prisma.billingPayment.findMany({
      where: { businessId },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
  ]);

  return { business, plan: planOf(business.plan), customers, smsUsed, payments };
}

/**
 * Applies a paid billing record to the business exactly once. Safe to call from
 * both the callback and an admin confirmation.
 */
export async function applyPaidBilling(paymentId: string) {
  const result = await prisma.$transaction(async (tx) => {
    const payment = await tx.billingPayment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.status === "PAID") return payment;

    await tx.billingPayment.update({
      where: { id: payment.id },
      data: { status: "PAID", paidAt: new Date() },
    });

    if (payment.purpose === "SUBSCRIPTION" && payment.plan) {
      await tx.business.update({
        where: { id: payment.businessId },
        data: {
          plan: payment.plan,
          planRenewsAt: new Date(
            Date.now() + (payment.cycle === "ANNUAL" ? 365 : 30) * 24 * 60 * 60 * 1000,
          ),
          smsCredits: { increment: planOf(payment.plan).smsIncluded },
          creditsRenewedAt: new Date(),
        },
      });
    } else if (payment.purpose === "SMS_TOPUP" && payment.credits) {
      await tx.business.update({
        where: { id: payment.businessId },
        data: { smsCredits: { increment: payment.credits } },
      });
    }

    void track("payment_confirmed", {
      businessId: payment.businessId,
      metadata: { purpose: payment.purpose, amountTzs: payment.amountTzs },
    });

    return { ...payment, status: "PAID" as const };
  });

  // A paid invoice qualifies any pending referral; rewards vest later.
  if (result) {
    void qualifyKredooPayment(result.businessId, result.amountTzs).catch((error) => {
      console.error("Referral qualification failed", error);
    });
  }

  return result;
}
