import "server-only";

import { readOnlyTransaction } from "@/lib/admin/data";
import { maskPhone } from "@/lib/admin/format";

export async function listAdminCatalogue(query: string) {
  const trimmed = query.trim().slice(0, 120);
  return readOnlyTransaction((tx) =>
    tx.catalogItem.findMany({
      where: trimmed
        ? {
            OR: [
              { name: { contains: trimmed, mode: "insensitive" } },
              { nameSw: { contains: trimmed, mode: "insensitive" } },
              { category: { contains: trimmed, mode: "insensitive" } },
              { aliases: { has: trimmed.toLowerCase() } },
            ],
          }
        : undefined,
      orderBy: [{ category: "asc" }, { name: "asc" }],
      take: 300,
      select: {
        id: true,
        name: true,
        nameSw: true,
        aliases: true,
        unit: true,
        category: true,
        active: true,
      },
    }),
  );
}

export async function getAdminInsights() {
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  return readOnlyTransaction(async (tx) => {
    const [groups, recent] = await Promise.all([
      tx.analyticsEvent.groupBy({
        by: ["event"],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      tx.analyticsEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
        select: { id: true, event: true, businessId: true, metadata: true, createdAt: true },
      }),
    ]);
    return {
      since,
      counts: Object.fromEntries(groups.map((row) => [row.event, row._count._all])) as Record<
        string,
        number
      >,
      recent,
    };
  });
}

export async function listPendingBillingPayments() {
  return readOnlyTransaction((tx) =>
    tx.billingPayment.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: {
        id: true,
        business: { select: { id: true, businessName: true } },
        purpose: true,
        cycle: true,
        plan: true,
        credits: true,
        amountTzs: true,
        payerPhone: true,
        createdAt: true,
      },
    }),
  ).then((rows) => rows.map((row) => ({ ...row, payerPhoneMasked: maskPhone(row.payerPhone) })));
}

export async function listAdminEmailJobs() {
  return readOnlyTransaction(async (tx) => {
    const [jobs, groups] = await Promise.all([
      tx.emailReminder.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          kind: true,
          toEmail: true,
          subject: true,
          status: true,
          error: true,
          sentAt: true,
          createdAt: true,
        },
      }),
      tx.emailReminder.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    return {
      jobs,
      counts: Object.fromEntries(groups.map((row) => [row.status, row._count._all])) as Record<
        string,
        number
      >,
    };
  });
}

export async function listAdminReferrals() {
  return readOnlyTransaction(async (tx) => {
    const referrals = await tx.referral.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        referrerId: true,
        refereeId: true,
        status: true,
        note: true,
        rewardReferrerUnits: true,
        rewardRefereeUnits: true,
        createdAt: true,
      },
    });
    const ids = [...new Set(referrals.flatMap((item) => [item.referrerId, item.refereeId]))];
    const businesses = ids.length
      ? await tx.business.findMany({
          where: { id: { in: ids } },
          select: { id: true, businessName: true },
        })
      : [];
    const names = new Map(businesses.map((business) => [business.id, business.businessName]));
    return referrals.map((referral) => ({
      ...referral,
      referrerName: names.get(referral.referrerId) ?? null,
      refereeName: names.get(referral.refereeId) ?? null,
    }));
  });
}

export async function listBusinessStaff(businessId: string) {
  return readOnlyTransaction((tx) =>
    tx.user.findMany({
      where: { businessId },
      orderBy: { createdAt: "asc" },
      take: 25,
      select: {
        id: true,
        name: true,
        role: true,
        phone: true,
        email: true,
        active: true,
        lastLoginAt: true,
      },
    }),
  );
}

/** Historical events from the retired /admin console. Kept read-only for continuity. */
export async function listLegacyPlatformAudit() {
  return readOnlyTransaction((tx) =>
    tx.platformAudit.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        description: true,
        metadata: true,
        createdAt: true,
        admin: { select: { email: true } },
      },
    }),
  );
}

/** Used by the console to display the configured email provider without exposing the key. */
export async function readEmailSettingsForAdmin() {
  const { getEmailSettings } = await import("@/lib/email");
  return getEmailSettings();
}

export async function readPaymentGatewayForAdmin() {
  const { getPaymentGateway } = await import("@/lib/payments/config");
  return getPaymentGateway();
}
