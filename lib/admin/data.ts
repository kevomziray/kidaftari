import "server-only";

import type { Prisma } from "@prisma/client";
import { PLANS, type PlanId } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import {
  estimateMonthlyPlanValueTzs,
  paidConversionRate,
  smsDeliveryRate,
} from "@/lib/admin/metrics";
import { maskPhone } from "@/lib/admin/format";
import { decryptSecret } from "@/lib/crypto";

export const ADMIN_DIRECTORY_PAGE_SIZE = 20;

export const ADMIN_DATA_GAPS: ReadonlyArray<string> = [
  "Churn cannot be computed: core businesses have no cancellation or churn timestamp.",
  "Upgrade/downgrade history is not a queryable core event stream; only current plans are available.",
  "No invoice ledger exists; pending payment attempts are shown as attempts, not as invoices.",
  "Provider routes, provider invoices and webhook delivery logs are not stored in the core schema.",
  "Region is not a structured field; the free-text business address is used for location filtering instead.",
  "Activation events come from onboardingCompletedAt only; finer product-activation telemetry is not available here.",
];

/**
 * Every core-data query in this module runs inside a PostgreSQL read-only
 * transaction. A write attempted through this transaction fails at the database
 * layer. Admin-owned tables are queried separately through Prisma.
 */
export async function readOnlyTransaction<T>(
  run: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRawUnsafe("SET TRANSACTION READ ONLY");
      return run(tx);
    },
    { maxWait: 5000, timeout: 20000 },
  );
}

export function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export type BusinessStatusFilter = "all" | "active" | "inactive";

export type BusinessDirectoryFilters = {
  q: string;
  plan: PlanId | "";
  status: BusinessStatusFilter;
  location: string;
  page: number;
};

const PLAN_IDS = Object.keys(PLANS) as PlanId[];

export function parseBusinessDirectoryFilters(
  params: Record<string, string | string[] | undefined>,
): BusinessDirectoryFilters {
  const rawPlan = firstParam(params.plan)?.toUpperCase();
  const rawStatus = firstParam(params.status);
  const pageNumber = Number(firstParam(params.page));
  return {
    q: (firstParam(params.q) ?? "").trim().slice(0, 120),
    plan: rawPlan && (PLAN_IDS as string[]).includes(rawPlan) ? (rawPlan as PlanId) : "",
    status: rawStatus === "active" || rawStatus === "inactive" ? rawStatus : "all",
    location: (firstParam(params.location) ?? "").trim().slice(0, 120),
    page: Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1,
  };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function businessWhere(filters: BusinessDirectoryFilters): Prisma.BusinessWhereInput {
  const and: Prisma.BusinessWhereInput[] = [];
  if (filters.q) {
    const q = filters.q;
    const or: Prisma.BusinessWhereInput[] = [
      { businessName: { contains: q, mode: "insensitive" } },
      { businessPhone: { contains: q } },
      { businessEmail: { contains: q, mode: "insensitive" } },
      {
        users: {
          some: {
            OR: [{ name: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }],
          },
        },
      },
    ];
    if (UUID_PATTERN.test(q)) or.push({ id: q });
    and.push({ OR: or });
  }
  if (filters.plan) and.push({ plan: filters.plan });
  if (filters.status === "active") and.push({ active: true });
  if (filters.status === "inactive") and.push({ active: false });
  if (filters.location) {
    and.push({ address: { contains: filters.location, mode: "insensitive" } });
  }
  return and.length ? { AND: and } : {};
}

export async function listBusinessDirectory(filters: BusinessDirectoryFilters) {
  const where = businessWhere(filters);
  const [total, rows] = await readOnlyTransaction((tx) =>
    Promise.all([
      tx.business.count({ where }),
      tx.business.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * ADMIN_DIRECTORY_PAGE_SIZE,
        take: ADMIN_DIRECTORY_PAGE_SIZE,
        select: {
          id: true,
          businessName: true,
          businessPhone: true,
          plan: true,
          active: true,
          smsCredits: true,
          planRenewsAt: true,
          onboardingCompletedAt: true,
          createdAt: true,
          users: {
            where: { role: "OWNER" },
            take: 1,
            select: { name: true, phone: true },
          },
          _count: { select: { customers: true, users: true } },
        },
      }),
    ]),
  );

  return {
    total,
    page: filters.page,
    pageSize: ADMIN_DIRECTORY_PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / ADMIN_DIRECTORY_PAGE_SIZE)),
    rows: rows.map((row) => ({
      id: row.id,
      businessName: row.businessName,
      businessPhoneMasked: maskPhone(row.businessPhone),
      plan: row.plan,
      active: row.active,
      smsCredits: row.smsCredits,
      planRenewsAt: row.planRenewsAt,
      onboardingCompletedAt: row.onboardingCompletedAt,
      createdAt: row.createdAt,
      ownerName: row.users[0]?.name ?? null,
      ownerPhoneMasked: maskPhone(row.users[0]?.phone ?? null),
      customerCount: row._count.customers,
      userCount: row._count.users,
    })),
  };
}

export async function businessExists(businessId: string): Promise<boolean> {
  if (!UUID_PATTERN.test(businessId)) return false;
  return readOnlyTransaction(async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: { id: true },
    });
    return Boolean(business);
  });
}

export async function getBusinessDetail(businessId: string) {
  if (!UUID_PATTERN.test(businessId)) return null;
  return readOnlyTransaction(async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: {
        id: true,
        businessName: true,
        businessPhone: true,
        businessEmail: true,
        address: true,
        language: true,
        active: true,
        onboardingCompletedAt: true,
        plan: true,
        planRenewsAt: true,
        smsCredits: true,
        creditsRenewedAt: true,
        createdAt: true,
        updatedAt: true,
        users: {
          where: { role: "OWNER" },
          take: 1,
          select: { name: true, phone: true, email: true, lastLoginAt: true },
        },
        _count: {
          select: {
            customers: true,
            creditTransactions: true,
            payments: true,
            reminders: true,
            smsMessages: true,
            users: true,
          },
        },
      },
    });
    if (!business) return null;
    const activeSessions = await tx.userSession.count({
      where: {
        revokedAt: null,
        expiresAt: { gt: new Date() },
        user: { businessId },
      },
    });
    return {
      ...business,
      owner: business.users[0] ?? null,
      activeSessions,
      counts: business._count,
    };
  });
}

export async function getAdminOverview() {
  const now = new Date();
  const since30 = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  return readOnlyTransaction(async (tx) => {
    const [
      totalBusinesses,
      newBusinesses30,
      activatedBusinesses,
      inactiveBusinesses,
      paidBusinesses,
      planGroups,
      activePaidBusinesses,
      collectedAll,
      collected30,
      pendingPayments,
      pendingPaymentsCount,
      failedPayments,
      failedPaymentsCount,
      smsTotal,
      smsStatusGroups,
      smsCost,
      credits,
      reminderGroups,
      worker,
      activeTenantSessions,
      nearLimitRows,
    ] = await Promise.all([
      tx.business.count(),
      tx.business.count({ where: { createdAt: { gte: since30 } } }),
      tx.business.count({ where: { onboardingCompletedAt: { not: null } } }),
      tx.business.count({ where: { active: false } }),
      tx.business.count({ where: { plan: { in: ["STARTER", "PRO", "ENTERPRISE"] } } }),
      tx.business.groupBy({ by: ["plan"], _count: { _all: true } }),
      tx.business.findMany({
        where: { active: true, plan: { in: ["STARTER", "PRO", "ENTERPRISE"] } },
        select: { plan: true, planRenewsAt: true },
      }),
      tx.billingPayment.aggregate({ where: { status: "PAID" }, _sum: { amountTzs: true } }),
      tx.billingPayment.aggregate({
        where: { status: "PAID", createdAt: { gte: since30 } },
        _sum: { amountTzs: true },
      }),
      tx.billingPayment.aggregate({
        where: { status: "PENDING" },
        _sum: { amountTzs: true },
      }),
      tx.billingPayment.count({ where: { status: "PENDING" } }),
      tx.billingPayment.aggregate({ where: { status: "FAILED" }, _sum: { amountTzs: true } }),
      tx.billingPayment.count({ where: { status: "FAILED" } }),
      tx.smsMessage.count(),
      tx.smsMessage.groupBy({ by: ["status"], _count: { _all: true } }),
      tx.smsMessage.aggregate({ _sum: { cost: true } }),
      tx.business.aggregate({ _sum: { smsCredits: true } }),
      tx.reminder.groupBy({ by: ["status"], _count: { _all: true } }),
      tx.serviceHeartbeat.findUnique({ where: { id: "cron" } }),
      tx.userSession.count({
        where: {
          revokedAt: null,
          expiresAt: { gt: now },
          user: { active: true, business: { active: true } },
        },
      }),
      tx.business.findMany({
        where: { active: true, plan: { in: ["STARTER", "PRO"] } },
        select: {
          id: true,
          businessName: true,
          plan: true,
          _count: { select: { customers: true } },
        },
      }),
    ]);

    const planCounts = new Map(planGroups.map((row) => [row.plan, row._count._all]));
    const smsCounts = new Map(smsStatusGroups.map((row) => [row.status, row._count._all]));
    const reminderCounts = new Map(reminderGroups.map((row) => [row.status, row._count._all]));
    const delivered = smsCounts.get("DELIVERED") ?? 0;
    const sent = smsCounts.get("SENT") ?? 0;
    const failed = smsCounts.get("FAILED") ?? 0;

    const estimatedMrrTzs = activePaidBusinesses.reduce(
      (sum, business) =>
        sum + estimateMonthlyPlanValueTzs(business.plan, business.planRenewsAt, now),
      0,
    );

    const nearLimit = nearLimitRows
      .map((business) => {
        const limit = PLANS[business.plan].customerLimit;
        if (!limit) return null;
        const ratio = business._count.customers / limit;
        if (ratio < 0.8) return null;
        return {
          id: business.id,
          businessName: business.businessName,
          plan: business.plan,
          customers: business._count.customers,
          limit,
          ratio,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null)
      .sort((left, right) => right.ratio - left.ratio)
      .slice(0, 5);

    return {
      generatedAt: now,
      businesses: {
        total: totalBusinesses,
        newLast30Days: newBusinesses30,
        activated: activatedBusinesses,
        onPaidPlan: paidBusinesses,
        paidConversionRate: paidConversionRate(paidBusinesses, totalBusinesses),
      },
      inactiveBusinesses,
      plans: PLAN_IDS.map((plan) => ({ plan, count: planCounts.get(plan) ?? 0 })),
      revenue: {
        collectedAllTimeTzs: collectedAll._sum.amountTzs ?? 0,
        collectedLast30DaysTzs: collected30._sum.amountTzs ?? 0,
        pendingAttemptsTzs: pendingPayments._sum.amountTzs ?? 0,
        pendingAttemptsCount: pendingPaymentsCount,
        failedAttemptsTzs: failedPayments._sum.amountTzs ?? 0,
        failedAttemptsCount: failedPaymentsCount,
        estimatedMrrTzs,
        estimatedArrTzs: estimatedMrrTzs * 12,
      },
      sms: {
        total: smsTotal,
        delivered,
        sent,
        failed,
        queued: (smsCounts.get("QUEUED") ?? 0) + (smsCounts.get("PROCESSING") ?? 0),
        cancelled: smsCounts.get("CANCELLED") ?? 0,
        providerCostTzs: smsCost._sum.cost ?? 0,
        creditsRemaining: credits._sum.smsCredits ?? 0,
        deliveryRate: smsDeliveryRate(delivered, sent, failed),
      },
      reminders: {
        pending: reminderCounts.get("PENDING") ?? 0,
        sent: reminderCounts.get("SENT") ?? 0,
        failed: reminderCounts.get("FAILED") ?? 0,
        cancelled: reminderCounts.get("CANCELLED") ?? 0,
      },
      alerts: {
        nearLimit,
      },
      worker,
      activeTenantSessions,
      dataGaps: ADMIN_DATA_GAPS,
    };
  });
}

export async function getPlanOverview() {
  const now = new Date();
  return readOnlyTransaction(async (tx) => {
    const [planGroups, renewals] = await Promise.all([
      tx.business.groupBy({ by: ["plan"], _count: { _all: true } }),
      tx.business.findMany({
        where: {
          plan: { in: ["STARTER", "PRO", "ENTERPRISE"] },
          planRenewsAt: { not: null, gte: now },
        },
        orderBy: { planRenewsAt: "asc" },
        take: 10,
        select: { id: true, businessName: true, plan: true, planRenewsAt: true, active: true },
      }),
    ]);
    const planCounts = new Map(planGroups.map((row) => [row.plan, row._count._all]));
    return {
      plans: PLAN_IDS.map((id) => ({
        ...PLANS[id],
        businesses: planCounts.get(id) ?? 0,
      })),
      renewals,
    };
  });
}

export type BillingFilters = {
  status: "" | "PENDING" | "PAID" | "FAILED" | "CANCELLED";
  provider: string;
  page: number;
};

export function parseBillingFilters(
  params: Record<string, string | string[] | undefined>,
): BillingFilters {
  const status = firstParam(params.status)?.toUpperCase();
  const page = Number(firstParam(params.page));
  return {
    status:
      status === "PENDING" || status === "PAID" || status === "FAILED" || status === "CANCELLED"
        ? status
        : "",
    provider: (firstParam(params.provider) ?? "").trim().slice(0, 40),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

export async function getBillingSummary() {
  return readOnlyTransaction(async (tx) => {
    const [paid, pending, failed, cancelled] = await Promise.all([
      tx.billingPayment.aggregate({
        where: { status: "PAID" },
        _sum: { amountTzs: true },
        _count: { _all: true },
      }),
      tx.billingPayment.aggregate({
        where: { status: "PENDING" },
        _sum: { amountTzs: true },
        _count: { _all: true },
      }),
      tx.billingPayment.aggregate({
        where: { status: "FAILED" },
        _sum: { amountTzs: true },
        _count: { _all: true },
      }),
      tx.billingPayment.aggregate({
        where: { status: "CANCELLED" },
        _sum: { amountTzs: true },
        _count: { _all: true },
      }),
    ]);
    return {
      paid: { amountTzs: paid._sum.amountTzs ?? 0, count: paid._count._all },
      pending: { amountTzs: pending._sum.amountTzs ?? 0, count: pending._count._all },
      failed: { amountTzs: failed._sum.amountTzs ?? 0, count: failed._count._all },
      cancelled: { amountTzs: cancelled._sum.amountTzs ?? 0, count: cancelled._count._all },
      dataGaps: [
        "No invoice table exists; these are payment attempts and completed payments only.",
        "Refund records and provider-side reconciliation states are not stored in the core schema.",
      ],
    };
  });
}

export async function listBillingPayments(filters: BillingFilters) {
  const where: Prisma.BillingPaymentWhereInput = {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.provider ? { provider: { contains: filters.provider, mode: "insensitive" } } : {}),
  };
  const [total, rows] = await readOnlyTransaction((tx) =>
    Promise.all([
      tx.billingPayment.count({ where }),
      tx.billingPayment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (filters.page - 1) * ADMIN_DIRECTORY_PAGE_SIZE,
        take: ADMIN_DIRECTORY_PAGE_SIZE,
        select: {
          id: true,
          business: { select: { id: true, businessName: true } },
          purpose: true,
          cycle: true,
          plan: true,
          credits: true,
          amountTzs: true,
          status: true,
          provider: true,
          providerReference: true,
          providerEventId: true,
          payerPhone: true,
          paidAt: true,
          createdAt: true,
        },
      }),
    ]),
  );
  return {
    total,
    page: filters.page,
    pageSize: ADMIN_DIRECTORY_PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / ADMIN_DIRECTORY_PAGE_SIZE)),
    rows: rows.map((row) => ({
      ...row,
      payerPhoneMasked: maskPhone(row.payerPhone),
      payerPhone: undefined,
    })),
  };
}

export async function getSmsOverview() {
  const now = new Date();
  const since24 = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const since7d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  return readOnlyTransaction(async (tx) => {
    const [
      statusGroups,
      providerGroups,
      typeGroups,
      costAgg,
      creditsAgg,
      topupAgg,
      failed24h,
      failed7d,
      queued,
      topBusinesses,
    ] = await Promise.all([
      tx.smsMessage.groupBy({ by: ["status"], _count: { _all: true } }),
      tx.smsMessage.groupBy({ by: ["provider"], _count: { _all: true }, _sum: { cost: true } }),
      tx.smsMessage.groupBy({ by: ["type"], _count: { _all: true } }),
      tx.smsMessage.aggregate({ _sum: { cost: true }, _avg: { attemptCount: true } }),
      tx.business.aggregate({ _sum: { smsCredits: true } }),
      tx.billingPayment.aggregate({
        where: { purpose: "SMS_TOPUP", status: "PAID" },
        _sum: { credits: true, amountTzs: true },
      }),
      tx.smsMessage.count({ where: { status: "FAILED", createdAt: { gte: since24 } } }),
      tx.smsMessage.count({ where: { status: "FAILED", createdAt: { gte: since7d } } }),
      tx.smsMessage.count({ where: { status: { in: ["QUEUED", "PROCESSING"] } } }),
      tx.business.findMany({
        orderBy: { smsCredits: "desc" },
        take: 10,
        select: { id: true, businessName: true, plan: true, smsCredits: true },
      }),
    ]);
    const topupByBusiness = await tx.billingPayment.groupBy({
      by: ["businessId"],
      where: {
        purpose: "SMS_TOPUP",
        status: "PAID",
        businessId: { in: topBusinesses.map((business) => business.id) },
      },
      _sum: { credits: true },
    });
    const topupMap = new Map(topupByBusiness.map((row) => [row.businessId, row._sum.credits ?? 0]));
    const statusCounts = new Map(statusGroups.map((row) => [row.status, row._count._all]));
    const delivered = statusCounts.get("DELIVERED") ?? 0;
    const sent = statusCounts.get("SENT") ?? 0;
    const failed = statusCounts.get("FAILED") ?? 0;
    return {
      statusCounts: Object.fromEntries(statusGroups.map((row) => [row.status, row._count._all])),
      providerCounts: providerGroups.map((row) => ({
        provider: row.provider,
        count: row._count._all,
        costTzs: row._sum.cost ?? 0,
      })),
      typeCounts: Object.fromEntries(typeGroups.map((row) => [row.type, row._count._all])),
      providerCostTzs: costAgg._sum.cost ?? 0,
      averageAttempts: costAgg._avg.attemptCount ?? 0,
      creditsRemaining: creditsAgg._sum.smsCredits ?? 0,
      purchasedCredits: topupAgg._sum.credits ?? 0,
      topupRevenueTzs: topupAgg._sum.amountTzs ?? 0,
      failedLast24h: failed24h,
      failedLast7d: failed7d,
      queued,
      deliveryRate: smsDeliveryRate(delivered, sent, failed),
      topBusinesses: topBusinesses.map((business) => ({
        ...business,
        purchasedCredits: topupMap.get(business.id) ?? 0,
      })),
      dataGaps: [
        "Provider route, per-message failure reason trends and provider invoices are not stored.",
        "Attempts are counted per message; a separate retry job log is not available.",
      ],
    };
  });
}

export async function getSystemHealth() {
  const now = new Date();
  const since24 = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return readOnlyTransaction(async (tx) => {
    const [worker, reminderGroups, smsGroups, billingGroups, smsFailed24h, billingFailed24h] =
      await Promise.all([
        tx.serviceHeartbeat.findUnique({ where: { id: "cron" } }),
        tx.reminder.groupBy({ by: ["status"], _count: { _all: true } }),
        tx.smsMessage.groupBy({ by: ["status"], _count: { _all: true } }),
        tx.billingPayment.groupBy({ by: ["status"], _count: { _all: true } }),
        tx.smsMessage.count({ where: { status: "FAILED", createdAt: { gte: since24 } } }),
        tx.billingPayment.count({ where: { status: "FAILED", createdAt: { gte: since24 } } }),
      ]);
    return {
      generatedAt: now,
      worker,
      reminders: Object.fromEntries(reminderGroups.map((row) => [row.status, row._count._all])),
      sms: Object.fromEntries(smsGroups.map((row) => [row.status, row._count._all])),
      billing: Object.fromEntries(billingGroups.map((row) => [row.status, row._count._all])),
      smsFailedLast24h: smsFailed24h,
      billingFailedLast24h: billingFailed24h,
      dataGaps: [
        "No queue worker metrics or webhook delivery log exists; queue depth is derived from message/reminder statuses.",
        "No external uptime probe is stored here; only the existing scheduler heartbeat is shown.",
      ],
    };
  });
}

export async function getAdminAuditLog(filters: { action: string; page: number }) {
  const where: Prisma.AdminAuditLogWhereInput = filters.action
    ? { action: { contains: filters.action, mode: "insensitive" } }
    : {};
  const [total, rows] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (filters.page - 1) * ADMIN_DIRECTORY_PAGE_SIZE,
      take: ADMIN_DIRECTORY_PAGE_SIZE,
      select: {
        id: true,
        actorEmail: true,
        actorRole: true,
        action: true,
        targetType: true,
        targetId: true,
        reason: true,
        reference: true,
        ipAddress: true,
        userAgent: true,
        before: true,
        after: true,
        createdAt: true,
      },
    }),
  ]);
  return {
    total,
    page: filters.page,
    pageSize: ADMIN_DIRECTORY_PAGE_SIZE,
    totalPages: Math.max(1, Math.ceil(total / ADMIN_DIRECTORY_PAGE_SIZE)),
    rows,
  };
}

export async function getBusinessAuditLog(businessId: string) {
  return prisma.adminAuditLog.findMany({
    where: { targetType: "business", targetId: businessId },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      actorEmail: true,
      actorRole: true,
      action: true,
      reason: true,
      createdAt: true,
    },
  });
}

export async function listBusinessNotes(businessId: string) {
  return prisma.adminNote.findMany({
    where: { businessId },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      body: true,
      createdAt: true,
      author: { select: { name: true, email: true, role: true } },
    },
  });
}

export async function listSupportRequests(filters?: { businessId?: string; page?: number }) {
  const page = Math.max(1, filters?.page ?? 1);
  const where: Prisma.AdminSupportRequestWhereInput = filters?.businessId
    ? { businessId: filters.businessId }
    : {};
  const [total, rows] = await Promise.all([
    prisma.adminSupportRequest.count({ where }),
    prisma.adminSupportRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * 25,
      take: 25,
      select: {
        id: true,
        businessId: true,
        reason: true,
        reference: true,
        scope: true,
        requestedExpiresAt: true,
        status: true,
        reviewNote: true,
        reviewedAt: true,
        createdAt: true,
        requestedBy: { select: { name: true, email: true, role: true } },
        reviewedBy: { select: { name: true, email: true } },
      },
    }),
  ]);
  const ids = [...new Set(rows.map((row) => row.businessId))];
  const names = ids.length
    ? await readOnlyTransaction((tx) =>
        tx.business.findMany({
          where: { id: { in: ids } },
          select: { id: true, businessName: true },
        }),
      )
    : [];
  const nameMap = new Map(names.map((row) => [row.id, row.businessName]));
  return {
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / 25)),
    rows: rows.map((row) => ({
      ...row,
      businessName: nameMap.get(row.businessId) ?? null,
    })),
  };
}

export async function listSavedViews(adminId: string) {
  return prisma.adminSavedView.findMany({
    where: { adminId },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, query: true, createdAt: true },
  });
}

export async function listAdminAccounts() {
  return prisma.adminUser.findMany({
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      active: true,
      lastLoginAt: true,
      createdAt: true,
      _count: { select: { sessions: true } },
    },
  });
}

export async function listOwnAdminSessions(adminId: string) {
  return prisma.adminSession.findMany({
    where: { adminId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastSeenAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      lastSeenAt: true,
      expiresAt: true,
      ipAddress: true,
      userAgent: true,
    },
  });
}
export async function getAdminMfaStatus(adminId: string) {
  const [admin, unusedRecoveryCodes] = await Promise.all([
    prisma.adminUser.findUnique({
      where: { id: adminId },
      select: { mfaEnabled: true, mfaSecretEncrypted: true },
    }),
    prisma.adminRecoveryCode.count({ where: { adminId, usedAt: null } }),
  ]);
  return {
    mfaEnabled: Boolean(admin?.mfaEnabled),
    setupStarted: Boolean(admin?.mfaSecretEncrypted) && !admin?.mfaEnabled,
    unusedRecoveryCodes,
  };
}

/** Pending TOTP secret for the currently authenticated admin's setup screen. */
export async function getAdminPendingMfaSecret(adminId: string): Promise<string | null> {
  const admin = await prisma.adminUser.findUnique({
    where: { id: adminId },
    select: { mfaEnabled: true, mfaSecretEncrypted: true },
  });
  if (!admin || admin.mfaEnabled || !admin.mfaSecretEncrypted) return null;
  return decryptSecret(admin.mfaSecretEncrypted);
}
