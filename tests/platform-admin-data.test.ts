import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const tx = {
    $executeRawUnsafe: vi.fn(),
    business: {
      count: vi.fn(),
      groupBy: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      aggregate: vi.fn(),
    },
    billingPayment: {
      aggregate: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      groupBy: vi.fn(),
    },
    smsMessage: { count: vi.fn(), groupBy: vi.fn(), aggregate: vi.fn() },
    reminder: { groupBy: vi.fn() },
    serviceHeartbeat: { findUnique: vi.fn() },
    userSession: { count: vi.fn() },
  };
  return {
    tx,
    transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { $transaction: mocks.transaction },
}));

import {
  ADMIN_DATA_GAPS,
  getAdminOverview,
  listBillingPayments,
  listBusinessDirectory,
  parseBusinessDirectoryFilters,
  readOnlyTransaction,
} from "@/lib/admin/data";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.transaction.mockImplementation(async (callback) => callback(mocks.tx));
  mocks.tx.$executeRawUnsafe.mockResolvedValue(0);
  mocks.tx.business.count.mockResolvedValue(0);
  mocks.tx.business.groupBy.mockResolvedValue([]);
  mocks.tx.business.findMany.mockResolvedValue([]);
  mocks.tx.business.aggregate.mockResolvedValue({ _sum: { smsCredits: 0 } });
  mocks.tx.billingPayment.aggregate.mockResolvedValue({ _sum: { amountTzs: 0 } });
  mocks.tx.billingPayment.count.mockResolvedValue(0);
  mocks.tx.smsMessage.count.mockResolvedValue(0);
  mocks.tx.smsMessage.groupBy.mockResolvedValue([]);
  mocks.tx.smsMessage.aggregate.mockResolvedValue({ _sum: { cost: 0 } });
  mocks.tx.reminder.groupBy.mockResolvedValue([]);
  mocks.tx.serviceHeartbeat.findUnique.mockResolvedValue(null);
  mocks.tx.userSession.count.mockResolvedValue(0);
});

describe("read-only core data access", () => {
  it("runs every core read inside SET TRANSACTION READ ONLY", async () => {
    const result = await readOnlyTransaction(async (tx) => {
      expect(tx.$executeRawUnsafe).toHaveBeenCalledWith("SET TRANSACTION READ ONLY");
      return "ok";
    });
    expect(result).toBe("ok");
    expect(mocks.tx.$executeRawUnsafe).toHaveBeenCalledWith("SET TRANSACTION READ ONLY");
  });

  it("masks contact details in the business directory and omits customers", async () => {
    mocks.tx.business.count.mockResolvedValue(1);
    mocks.tx.business.findMany.mockResolvedValue([
      {
        id: "11111111-1111-4111-8111-111111111111",
        businessName: "Duka",
        businessPhone: "+255712345678",
        plan: "PRO",
        active: true,
        smsCredits: 12,
        planRenewsAt: null,
        onboardingCompletedAt: new Date(),
        createdAt: new Date("2026-01-01T00:00:00Z"),
        users: [{ name: "Owner", phone: "+255754123456" }],
        _count: { customers: 7, users: 2 },
      },
    ]);

    const result = await listBusinessDirectory({
      q: "",
      plan: "",
      status: "all",
      location: "",
      page: 1,
    });

    expect(result.total).toBe(1);
    expect(result.rows[0]).toMatchObject({
      businessPhoneMasked: "•••• 5678",
      ownerPhoneMasked: "•••• 3456",
      ownerName: "Owner",
      customerCount: 7,
      userCount: 2,
    });
    expect(JSON.stringify(result.rows)).not.toContain("+255712345678");
    expect(JSON.stringify(result.rows)).not.toContain("+255754123456");
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 20000,
    });
    const select = mocks.tx.business.findMany.mock.calls[0][0].select;
    expect(select).not.toHaveProperty("customers");
    expect(select).not.toHaveProperty("payments");
    expect(select).not.toHaveProperty("smsMessages");
  });

  it("parses only allow-listed directory filters", () => {
    expect(
      parseBusinessDirectoryFilters({
        q: "  duka ",
        plan: "pro",
        status: "inactive",
        location: "Arusha",
        page: "2",
      }),
    ).toEqual({ q: "duka", plan: "PRO", status: "inactive", location: "Arusha", page: 2 });
    expect(parseBusinessDirectoryFilters({ plan: "GOLD", status: "weird", page: "-3" })).toEqual({
      q: "",
      plan: "",
      status: "all",
      location: "",
      page: 1,
    });
  });

  it("masks payer phone numbers and never selects raw provider payloads", async () => {
    mocks.tx.billingPayment.count.mockResolvedValue(1);
    mocks.tx.billingPayment.findMany.mockResolvedValue([
      {
        id: "pay-1",
        business: { id: "biz-1", businessName: "Duka" },
        purpose: "SUBSCRIPTION",
        cycle: "MONTHLY",
        plan: "PRO",
        credits: null,
        amountTzs: 17200,
        status: "PAID",
        provider: "palmpesa",
        providerReference: "ref-1234567890",
        providerEventId: "evt-1",
        payerPhone: "+255712345678",
        paidAt: new Date(),
        createdAt: new Date(),
      },
    ]);

    const result = await listBillingPayments({ status: "", provider: "", page: 1 });
    expect(result.rows[0].payerPhoneMasked).toBe("•••• 5678");
    expect(JSON.stringify(result.rows)).not.toContain("+255712345678");
    const selection = mocks.tx.billingPayment.findMany.mock.calls[0][0].select;
    expect(selection).not.toHaveProperty("rawPayload");
  });

  it("reports zero-safe overview values and lists data gaps instead of inventing metrics", async () => {
    const overview = await getAdminOverview();
    expect(overview.businesses.total).toBe(0);
    expect(overview.businesses.paidConversionRate).toBeNull();
    expect(overview.revenue.estimatedMrrTzs).toBe(0);
    expect(overview.sms.deliveryRate).toBeNull();
    expect(overview.worker).toBeNull();
    expect(overview.dataGaps).toEqual(ADMIN_DATA_GAPS);
    expect(overview.dataGaps.some((gap) => gap.toLowerCase().includes("churn"))).toBe(true);
    expect(mocks.tx.$executeRawUnsafe).toHaveBeenCalledWith("SET TRANSACTION READ ONLY");
  });
});
