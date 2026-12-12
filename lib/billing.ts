import "server-only";

import type { Plan, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type PlanDefinition = {
  id: Plan;
  name: string;
  priceTzs: number;
  /** Null means unlimited. */
  customerLimit: number | null;
  smsIncluded: number;
  summary: string;
};

export const PLANS: Record<Plan, PlanDefinition> = {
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
export const TOPUPS = [
  { credits: 100, amountTzs: 100 * SMS_UNIT_PRICE_TZS },
  { credits: 500, amountTzs: 500 * SMS_UNIT_PRICE_TZS },
] as const;

const RENEWAL_MS = 30 * 24 * 60 * 60 * 1000;

export function planOf(plan: Plan) {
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
  return prisma.$transaction(async (tx) => {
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
          planRenewsAt: new Date(Date.now() + RENEWAL_MS),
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

    return { ...payment, status: "PAID" as const };
  });
}
