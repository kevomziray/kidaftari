import "server-only";

import type {
  FinancialStatus,
  PaymentMethod,
  Prisma,
  ReminderKind,
  ReminderStatus,
} from "@prisma/client";
import { getCustomerList } from "@/lib/customer-data";
import { addDays, dateFromInput, dateKeyInTanzania, todayInTanzania } from "@/lib/dates";
import { prisma } from "@/lib/prisma";

export const PAGE_SIZE = 20;

// -----------------------------------------------------------------------------
// Filters
// -----------------------------------------------------------------------------

export const LEDGER_FILTERS = ["all", "active", "reversed"] as const;
export type LedgerFilter = (typeof LEDGER_FILTERS)[number];

export const PAYMENT_METHOD_FILTERS = ["all", "CASH", "MOBILE_MONEY", "BANK", "OTHER"] as const;
export type PaymentMethodFilter = (typeof PAYMENT_METHOD_FILTERS)[number];

export const CREDIT_FILTERS = ["all", "active", "overdue", "due-soon", "reversed"] as const;
export type CreditFilter = (typeof CREDIT_FILTERS)[number];

export const REMINDER_STATUS_FILTERS = ["all", "pending", "sent", "failed", "cancelled"] as const;
export type ReminderStatusFilter = (typeof REMINDER_STATUS_FILTERS)[number];

export function pickFilter<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Query strings are user input; anything that is not a positive integer is page one. */
export function parsePage(value: string | undefined) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function pageCountFor(total: number) {
  return Math.max(1, Math.ceil(total / PAGE_SIZE));
}

function inactiveStatuses(): FinancialStatus[] {
  return ["REVERSED", "CANCELLED"];
}

function ledgerStatusWhere(filter: LedgerFilter): Prisma.PaymentWhereInput {
  if (filter === "active") return { status: "ACTIVE" };
  if (filter === "reversed") return { status: { in: inactiveStatuses() } };
  return {};
}

// -----------------------------------------------------------------------------
// Payment ledger
// -----------------------------------------------------------------------------

export type PaymentListOptions = {
  q?: string;
  status?: LedgerFilter;
  method?: PaymentMethodFilter;
  page?: number;
};

export async function getPaymentList(businessId: string, options: PaymentListOptions = {}) {
  const page = Math.max(1, options.page ?? 1);
  const query = options.q?.trim() ?? "";
  const method: PaymentMethodFilter = options.method ?? "all";
  const where: Prisma.PaymentWhereInput = {
    businessId,
    ...ledgerStatusWhere(options.status ?? "all"),
    ...(method === "all" ? {} : { paymentMethod: method as PaymentMethod }),
    ...(query
      ? {
          OR: [
            { reference: { contains: query, mode: "insensitive" as const } },
            { notes: { contains: query, mode: "insensitive" as const } },
            { customer: { fullName: { contains: query, mode: "insensitive" as const } } },
            { customer: { customerNumber: { contains: query, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: {
        customer: { select: { id: true, fullName: true, customerNumber: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  return { rows, total, page, pageCount: pageCountFor(total) };
}

// -----------------------------------------------------------------------------
// Credit ledger
// -----------------------------------------------------------------------------

export type CreditListOptions = {
  q?: string;
  filter?: CreditFilter;
  page?: number;
};

export async function getCreditList(businessId: string, options: CreditListOptions = {}) {
  const page = Math.max(1, options.page ?? 1);
  const query = options.q?.trim() ?? "";
  const filter: CreditFilter = options.filter ?? "all";
  const today = todayInTanzania();
  const dueSoon = addDays(today, 3);

  const dueFilter =
    filter === "overdue"
      ? { dueDate: { lt: today } }
      : filter === "due-soon"
        ? { dueDate: { gte: today, lte: dueSoon } }
        : {};
  const stateFilter =
    filter === "overdue" || filter === "due-soon"
      ? ({ status: "ACTIVE" } as const)
      : filter === "active"
        ? ({ status: "ACTIVE" } as const)
        : filter === "reversed"
          ? ({ status: { in: inactiveStatuses() } } as const)
          : {};

  const where: Prisma.CreditTransactionWhereInput = {
    businessId,
    ...stateFilter,
    ...dueFilter,
    ...(query
      ? {
          OR: [
            { description: { contains: query, mode: "insensitive" as const } },
            { transactionNumber: { contains: query, mode: "insensitive" as const } },
            { customer: { fullName: { contains: query, mode: "insensitive" as const } } },
            { customer: { customerNumber: { contains: query, mode: "insensitive" as const } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.creditTransaction.count({ where }),
    prisma.creditTransaction.findMany({
      where,
      include: {
        customer: { select: { id: true, fullName: true, customerNumber: true } },
        createdBy: { select: { name: true } },
      },
      orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  return { rows, total, page, pageCount: pageCountFor(total) };
}

// -----------------------------------------------------------------------------
// Reminder queue
// -----------------------------------------------------------------------------

const reminderStatusMap: Record<Exclude<ReminderStatusFilter, "all">, ReminderStatus> = {
  pending: "PENDING",
  sent: "SENT",
  failed: "FAILED",
  cancelled: "CANCELLED",
};

export async function getReminderList(
  businessId: string,
  options: { status?: ReminderStatusFilter; page?: number } = {},
) {
  const page = Math.max(1, options.page ?? 1);
  const filter: ReminderStatusFilter = options.status ?? "all";
  const where: Prisma.ReminderWhereInput = {
    businessId,
    ...(filter === "all" ? {} : { status: reminderStatusMap[filter] }),
  };

  const [total, rows] = await prisma.$transaction([
    prisma.reminder.count({ where }),
    prisma.reminder.findMany({
      where,
      include: {
        customer: { select: { id: true, fullName: true, customerNumber: true, phone: true } },
        smsMessage: {
          select: { status: true, provider: true, sentAt: true, failureReason: true },
        },
      },
      orderBy: [{ scheduledAt: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);

  return {
    rows: rows.map((reminder) => ({
      ...reminder,
      phoneNumber: reminder.customer.phone,
    })),
    total,
    page,
    pageCount: pageCountFor(total),
  };
}

export const reminderKindLabels: Record<ReminderKind, string> = {
  DUE_SOON: "Due soon",
  DUE_TODAY: "Due today",
  OVERDUE: "Overdue",
  MANUAL: "Manual",
};

// -----------------------------------------------------------------------------
// Reports
// -----------------------------------------------------------------------------

export const AGING_BUCKETS = [
  { key: "not-due", label: "Not yet due" },
  { key: "1-30", label: "1–30 days overdue" },
  { key: "31-60", label: "31–60 days overdue" },
  { key: "61-90", label: "61–90 days overdue" },
  { key: "90-plus", label: "90+ days overdue" },
  { key: "no-due", label: "No due date" },
] as const;

export type AgingBucketKey = (typeof AGING_BUCKETS)[number]["key"];

export type AgingBucket = {
  key: AgingBucketKey;
  label: string;
  count: number;
  amountTzs: number;
};

export type AgingEntry = { amountTzs: number; dueDate: Date | null };

export function agingBucketKey(dueDate: Date | null, asOf: Date): AgingBucketKey {
  if (!dueDate) return "no-due";
  const daysOverdue = Math.floor((asOf.getTime() - dueDate.getTime()) / 86_400_000);
  if (daysOverdue <= 0) return "not-due";
  if (daysOverdue <= 30) return "1-30";
  if (daysOverdue <= 60) return "31-60";
  if (daysOverdue <= 90) return "61-90";
  return "90-plus";
}

/**
 * Buckets each customer's outstanding balance by how overdue their oldest
 * outstanding credit is. Balances are already FIFO-allocated per customer by
 * `buildCustomerFinancials`, so this does not re-allocate payments.
 */
export function buildAgingBuckets(
  entries: AgingEntry[],
  asOf: Date = todayInTanzania(),
): AgingBucket[] {
  const buckets: AgingBucket[] = AGING_BUCKETS.map((bucket) => ({
    key: bucket.key,
    label: bucket.label,
    count: 0,
    amountTzs: 0,
  }));
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));

  for (const entry of entries) {
    if (entry.amountTzs <= 0) continue;
    const bucket = byKey.get(agingBucketKey(entry.dueDate, asOf));
    if (!bucket) continue;
    bucket.count += 1;
    bucket.amountTzs += entry.amountTzs;
  }

  return buckets;
}

export function monthStartInTanzania(asOf: Date = todayInTanzania()) {
  return dateFromInput(`${dateKeyInTanzania(asOf).slice(0, 7)}-01`);
}

export async function getReportSummary(businessId: string) {
  const today = todayInTanzania();
  const weekStart = addDays(today, -6);
  const monthStart = monthStartInTanzania(today);

  const [customers, collectedToday, collectedWeek, collectedMonth, issuedMonth] = await Promise.all(
    [
      getCustomerList(businessId),
      prisma.payment.aggregate({
        where: { businessId, status: "ACTIVE", paymentDate: { gte: today } },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { businessId, status: "ACTIVE", paymentDate: { gte: weekStart } },
        _sum: { amount: true },
      }),
      prisma.payment.aggregate({
        where: { businessId, status: "ACTIVE", paymentDate: { gte: monthStart } },
        _sum: { amount: true },
      }),
      prisma.creditTransaction.aggregate({
        where: { businessId, status: "ACTIVE", transactionDate: { gte: monthStart } },
        _sum: { amount: true },
      }),
    ],
  );

  const withBalance = customers.filter((customer) => customer.balanceTzs > 0);
  const aging = buildAgingBuckets(
    withBalance.map((customer) => ({
      amountTzs: customer.balanceTzs,
      dueDate: customer.oldestOutstanding?.date ?? null,
    })),
    today,
  );

  return {
    outstandingTzs: withBalance.reduce((sum, customer) => sum + customer.balanceTzs, 0),
    customersWithBalance: withBalance.length,
    aging,
    topDebtors: [...withBalance]
      .sort((left, right) => right.balanceTzs - left.balanceTzs)
      .slice(0, 5)
      .map((customer) => ({
        id: customer.id,
        fullName: customer.fullName,
        customerNumber: customer.customerNumber,
        balanceTzs: customer.balanceTzs,
        status: customer.status,
      })),
    collectedTodayTzs: collectedToday._sum.amount ?? 0,
    collectedWeekTzs: collectedWeek._sum.amount ?? 0,
    collectedMonthTzs: collectedMonth._sum.amount ?? 0,
    issuedMonthTzs: issuedMonth._sum.amount ?? 0,
  };
}
