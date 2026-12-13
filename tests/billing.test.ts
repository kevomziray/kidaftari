import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    business: { findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    billingPayment: { findUnique: vi.fn(), update: vi.fn() },
    customer: { count: vi.fn() },
    user: { count: vi.fn() },
    smsMessage: { count: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import {
  applyPaidBilling,
  consumeSmsCredit,
  customerAllowance,
  staffAllowance,
  ensureMonthlyCredits,
  PLANS,
  SMS_UNIT_PRICE_TZS,
} from "@/lib/billing";
import { prisma } from "@/lib/prisma";

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => unknown) =>
    callback(prisma)) as never);
});

describe("plan definitions", () => {
  it("matches the published limits and prices", () => {
    expect(PLANS.FREE).toMatchObject({ priceTzs: 0, customerLimit: 5, smsIncluded: 0 });
    expect(PLANS.STARTER).toMatchObject({
      priceTzs: 8000,
      priceAnnualTzs: 80000,
      customerLimit: 30,
      smsIncluded: 100,
    });
    expect(PLANS.PRO).toMatchObject({
      priceTzs: 17200,
      priceAnnualTzs: 172000,
      customerLimit: 200,
      smsIncluded: 300,
    });
    expect(PLANS.ENTERPRISE).toMatchObject({
      priceTzs: 57200,
      customerLimit: null,
      smsIncluded: 1000,
    });
    expect(SMS_UNIT_PRICE_TZS).toBe(25);
  });
});

describe("customer allowance", () => {
  it("blocks new customers at the free limit", async () => {
    vi.mocked(prisma.customer.count).mockResolvedValue(5);
    await expect(customerAllowance("b1", "FREE")).resolves.toEqual({
      used: 5,
      limit: 5,
      allowed: false,
    });
  });

  it("allows more below the limit and unlimited on Pro", async () => {
    vi.mocked(prisma.customer.count).mockResolvedValue(3);
    await expect(customerAllowance("b1", "FREE")).resolves.toMatchObject({ allowed: true });
    vi.mocked(prisma.customer.count).mockResolvedValue(5_000);
    await expect(customerAllowance("b1", "ENTERPRISE")).resolves.toMatchObject({ allowed: true });
  });
});

describe("SMS credits", () => {
  it("spends a credit only when the wallet has one", async () => {
    vi.mocked(prisma.business.updateMany).mockResolvedValue({ count: 1 } as never);
    await expect(consumeSmsCredit(prisma as never, "b1")).resolves.toBe(true);
    vi.mocked(prisma.business.updateMany).mockResolvedValue({ count: 0 } as never);
    await expect(consumeSmsCredit(prisma as never, "b1")).resolves.toBe(false);
    expect(prisma.business.updateMany).toHaveBeenCalledWith({
      where: { id: "b1", smsCredits: { gt: 0 } },
      data: { smsCredits: { decrement: 1 } },
    });
  });

  it("counts the owner against the seat limit", async () => {
    vi.mocked(prisma.user.count).mockResolvedValue(2);
    await expect(staffAllowance("b1", "FREE")).resolves.toEqual({
      used: 2,
      limit: 2,
      allowed: false,
    });
    vi.mocked(prisma.user.count).mockResolvedValue(4);
    await expect(staffAllowance("b1", "STARTER")).resolves.toMatchObject({ allowed: true });
  });
  it("grants the monthly allowance once 30 days have passed", async () => {
    const longAgo = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    vi.mocked(prisma.business.findUnique).mockResolvedValue({
      plan: "STARTER",
      smsCredits: 3,
      creditsRenewedAt: longAgo,
    } as never);
    vi.mocked(prisma.business.update).mockResolvedValue({} as never);

    await ensureMonthlyCredits("b1");
    expect(prisma.business.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ smsCredits: 103 }) }),
    );
  });

  it("does not grant twice inside the month", async () => {
    vi.mocked(prisma.business.findUnique).mockResolvedValue({
      plan: "STARTER",
      smsCredits: 3,
      creditsRenewedAt: new Date(),
    } as never);
    await ensureMonthlyCredits("b1");
    expect(prisma.business.update).not.toHaveBeenCalled();
  });
});

describe("applying a paid billing record", () => {
  it("upgrades the plan and grants the included credits", async () => {
    vi.mocked(prisma.billingPayment.findUnique).mockResolvedValue({
      id: "pay-1",
      businessId: "b1",
      purpose: "SUBSCRIPTION",
      plan: "STARTER",
      credits: null,
      status: "PENDING",
    } as never);
    vi.mocked(prisma.billingPayment.update).mockResolvedValue({} as never);
    vi.mocked(prisma.business.update).mockResolvedValue({} as never);

    await applyPaidBilling("pay-1");

    expect(prisma.billingPayment.update).toHaveBeenCalledWith({
      where: { id: "pay-1" },
      data: { status: "PAID", paidAt: expect.any(Date) },
    });
    expect(prisma.business.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          plan: "STARTER",
          smsCredits: { increment: 100 },
        }),
      }),
    );
  });

  it("adds top-up credits without changing the plan", async () => {
    vi.mocked(prisma.billingPayment.findUnique).mockResolvedValue({
      id: "pay-2",
      businessId: "b1",
      purpose: "SMS_TOPUP",
      plan: null,
      credits: 100,
      status: "PENDING",
    } as never);
    vi.mocked(prisma.billingPayment.update).mockResolvedValue({} as never);
    vi.mocked(prisma.business.update).mockResolvedValue({} as never);

    await applyPaidBilling("pay-2");
    expect(prisma.business.update).toHaveBeenCalledWith({
      where: { id: "b1" },
      data: { smsCredits: { increment: 100 } },
    });
  });

  it("renews for a full year when the payment is annual", async () => {
    const before = Date.now();
    vi.mocked(prisma.billingPayment.findUnique).mockResolvedValue({
      id: "pay-4",
      businessId: "b1",
      purpose: "SUBSCRIPTION",
      plan: "PRO",
      credits: null,
      status: "PENDING",
      cycle: "ANNUAL",
    } as never);
    vi.mocked(prisma.billingPayment.update).mockResolvedValue({} as never);
    vi.mocked(prisma.business.update).mockResolvedValue({} as never);

    await applyPaidBilling("pay-4");

    const update = vi.mocked(prisma.business.update).mock.calls[0][0] as {
      data: { planRenewsAt: Date };
    };
    const days = (update.data.planRenewsAt.getTime() - before) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(360);
    expect(days).toBeLessThan(370);
  });
  it("ignores a payment that is already paid", async () => {
    vi.mocked(prisma.billingPayment.findUnique).mockResolvedValue({
      id: "pay-3",
      status: "PAID",
    } as never);
    await applyPaidBilling("pay-3");
    expect(prisma.billingPayment.update).not.toHaveBeenCalled();
    expect(prisma.business.update).not.toHaveBeenCalled();
  });
});
