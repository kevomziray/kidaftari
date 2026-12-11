import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    payment: { count: vi.fn(), findMany: vi.fn(), aggregate: vi.fn() },
    creditTransaction: { count: vi.fn(), findMany: vi.fn(), aggregate: vi.fn() },
    reminder: { count: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/customer-data", () => ({ getCustomerList: vi.fn() }));

import { getCustomerList } from "@/lib/customer-data";
import {
  agingBucketKey,
  buildAgingBuckets,
  getCreditList,
  getPaymentList,
  getReportSummary,
  pageCountFor,
  parsePage,
  pickFilter,
  REMINDER_STATUS_FILTERS,
} from "@/lib/ledger-data";
import { prisma } from "@/lib/prisma";

const date = (value: string) => new Date(value + "T12:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation((async (operations: unknown[]) =>
    Promise.all(operations)) as never);
  vi.mocked(prisma.payment.count).mockResolvedValue(0);
  vi.mocked(prisma.payment.findMany).mockResolvedValue([]);
  vi.mocked(prisma.creditTransaction.count).mockResolvedValue(0);
  vi.mocked(prisma.creditTransaction.findMany).mockResolvedValue([]);
});

describe("query string and pagination helpers", () => {
  it("only accepts positive integers as page numbers", () => {
    expect(parsePage(undefined)).toBe(1);
    expect(parsePage("1")).toBe(1);
    expect(parsePage("7")).toBe(7);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("-3")).toBe(1);
    expect(parsePage("2.5")).toBe(1);
    expect(parsePage("abc")).toBe(1);
  });

  it("never reports zero pages", () => {
    expect(pageCountFor(0)).toBe(1);
    expect(pageCountFor(1)).toBe(1);
    expect(pageCountFor(20)).toBe(1);
    expect(pageCountFor(21)).toBe(2);
    expect(pageCountFor(40)).toBe(2);
  });

  it("falls back to the default filter for unknown values", () => {
    expect(pickFilter("sent", REMINDER_STATUS_FILTERS, "all")).toBe("sent");
    expect(pickFilter("bogus", REMINDER_STATUS_FILTERS, "all")).toBe("all");
    expect(pickFilter(undefined, REMINDER_STATUS_FILTERS, "all")).toBe("all");
  });
});

describe("ledger queries", () => {
  it("scopes payments to the business, applies filters, and pages with a fixed size", async () => {
    vi.mocked(prisma.payment.count).mockResolvedValue(45);
    await getPaymentList("business-one", {
      q: "Neema",
      status: "active",
      method: "CASH",
      page: 3,
    });

    const [countArgs] = vi.mocked(prisma.payment.count).mock.calls[0] as [{ where: unknown }];
    expect(countArgs.where).toMatchObject({
      businessId: "business-one",
      status: "ACTIVE",
      paymentMethod: "CASH",
    });
    expect(JSON.stringify(countArgs.where)).toContain("Neema");

    const findArgs = vi.mocked(prisma.payment.findMany).mock.calls[0][0]!;
    expect(findArgs).toMatchObject({ skip: 40, take: 20 });
    expect(findArgs.where).toMatchObject({ businessId: "business-one" });
  });

  it("treats reversed filter as both reversed and cancelled, and defaults to no status filter", async () => {
    await getPaymentList("business-one", { status: "reversed" });
    const reversedWhere = (vi.mocked(prisma.payment.count).mock.calls[0][0] as { where: unknown })
      .where;
    expect(reversedWhere).toMatchObject({ status: { in: ["REVERSED", "CANCELLED"] } });

    await getPaymentList("business-one");
    const allWhere = (vi.mocked(prisma.payment.count).mock.calls[1][0] as { where: unknown }).where;
    expect(allWhere).not.toHaveProperty("status");
  });

  it("bounds the overdue credit filter to active rows before today", async () => {
    await getCreditList("business-one", { filter: "overdue" });
    const where = (
      vi.mocked(prisma.creditTransaction.count).mock.calls[0][0] as {
        where: { status: string; dueDate: { lt: Date } };
      }
    ).where;
    expect(where.status).toBe("ACTIVE");
    expect(where.dueDate.lt).toBeInstanceOf(Date);
  });

  it("scopes credit queries to the business and searches customer fields", async () => {
    await getCreditList("business-one", { q: "KDF-000001" });
    const where = (vi.mocked(prisma.creditTransaction.count).mock.calls[0][0] as { where: unknown })
      .where;
    expect(where).toMatchObject({ businessId: "business-one" });
    expect(JSON.stringify(where)).toContain("customerNumber");
  });
});

describe("balance aging", () => {
  const asOf = date("2026-09-30");

  it("classifies boundaries correctly", () => {
    expect(agingBucketKey(null, asOf)).toBe("no-due");
    expect(agingBucketKey(date("2026-10-05"), asOf)).toBe("not-due");
    expect(agingBucketKey(asOf, asOf)).toBe("not-due");
    expect(agingBucketKey(date("2026-09-29"), asOf)).toBe("1-30");
    expect(agingBucketKey(date("2026-08-31"), asOf)).toBe("1-30");
    expect(agingBucketKey(date("2026-08-30"), asOf)).toBe("31-60");
    expect(agingBucketKey(date("2026-07-02"), asOf)).toBe("61-90");
    expect(agingBucketKey(date("2026-06-01"), asOf)).toBe("90-plus");
  });

  it("sums balances and customer counts per bucket, ignoring settled balances", () => {
    const buckets = buildAgingBuckets(
      [
        { amountTzs: 10_000, dueDate: date("2026-10-04") },
        { amountTzs: 5_000, dueDate: date("2026-09-20") },
        { amountTzs: 7_000, dueDate: date("2026-08-01") },
        { amountTzs: 3_000, dueDate: null },
        { amountTzs: 0, dueDate: null },
      ],
      asOf,
    );

    const byKey = Object.fromEntries(buckets.map((bucket) => [bucket.key, bucket]));
    expect(byKey["not-due"]).toMatchObject({ count: 1, amountTzs: 10_000 });
    expect(byKey["1-30"]).toMatchObject({ count: 1, amountTzs: 5_000 });
    expect(byKey["31-60"]).toMatchObject({ count: 1, amountTzs: 7_000 });
    expect(byKey["no-due"]).toMatchObject({ count: 1, amountTzs: 3_000 });
    expect(byKey["90-plus"]).toMatchObject({ count: 0, amountTzs: 0 });
  });
});

describe("report summary", () => {
  it("composes totals, aging, and the largest balances for one tenant", async () => {
    vi.mocked(getCustomerList).mockResolvedValue([
      {
        id: "customer-1",
        fullName: "Neema Juma",
        customerNumber: "KDF-000001",
        balanceTzs: 40_000,
        status: "OVERDUE",
        oldestOutstanding: { date: date("2026-08-01"), amountTzs: 40_000 },
      },
      {
        id: "customer-2",
        fullName: "Juma Said",
        customerNumber: "KDF-000002",
        balanceTzs: 10_000,
        status: "ACTIVE_CREDIT",
        oldestOutstanding: null,
      },
      {
        id: "customer-3",
        fullName: "Settled Shop",
        customerNumber: "KDF-000003",
        balanceTzs: 0,
        status: "PAID",
        oldestOutstanding: null,
      },
    ] as never);
    vi.mocked(prisma.payment.aggregate).mockResolvedValue({ _sum: { amount: 1_500 } } as never);
    vi.mocked(prisma.creditTransaction.aggregate).mockResolvedValue({
      _sum: { amount: 2_500 },
    } as never);

    const report = await getReportSummary("business-one");

    expect(report.outstandingTzs).toBe(50_000);
    expect(report.customersWithBalance).toBe(2);
    expect(report.topDebtors.map((customer) => customer.id)).toEqual(["customer-1", "customer-2"]);
    expect(report.collectedTodayTzs).toBe(1_500);
    expect(report.collectedWeekTzs).toBe(1_500);
    expect(report.collectedMonthTzs).toBe(1_500);
    expect(report.issuedMonthTzs).toBe(2_500);

    const aged = report.aging.reduce((sum, bucket) => sum + bucket.amountTzs, 0);
    expect(aged).toBe(50_000);

    for (const call of vi.mocked(prisma.payment.aggregate).mock.calls) {
      expect(call[0]).toMatchObject({ where: { businessId: "business-one", status: "ACTIVE" } });
    }
  });
});
