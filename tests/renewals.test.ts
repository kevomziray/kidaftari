import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/sms", () => ({ getSmsProvider: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    business: { findMany: vi.fn(), update: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));

import { runRenewalCycle } from "@/lib/renewals";
import { getSmsProvider } from "@/lib/sms";
import { prisma } from "@/lib/prisma";

const send = vi.fn();
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.resetAllMocks();
  send.mockResolvedValue({ providerMessageId: "mock" });
  vi.mocked(getSmsProvider).mockReturnValue({ name: "MOCK", send } as never);
  vi.mocked(prisma.business.update).mockResolvedValue({} as never);
});

function business(overrides: Record<string, unknown> = {}) {
  return {
    id: "b1",
    businessName: "Kelvin Shop",
    plan: "STARTER" as const,
    planRenewsAt: new Date(Date.now() + 5 * DAY),
    renewalReminder7At: null,
    renewalReminder1At: null,
    ...overrides,
  };
}

describe("renewal reminders", () => {
  it("texts the owner inside the seven-day window and records it", async () => {
    vi.mocked(prisma.business.findMany).mockResolvedValue([business()] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { phone: "+255745114431", language: "SW" },
    ] as never);

    const outcome = await runRenewalCycle();
    expect(outcome.reminded).toBe(1);
    expect(send).toHaveBeenCalledOnce();
    expect(String(send.mock.calls[0][0].body)).toContain("Kelvin Shop");
    expect(prisma.business.update).toHaveBeenCalledWith({
      where: { id: "b1" },
      data: { renewalReminder7At: expect.any(Date) },
    });
  });

  it("does not text a shop renewing in three weeks", async () => {
    vi.mocked(prisma.business.findMany).mockResolvedValue([
      business({ planRenewsAt: new Date(Date.now() + 21 * DAY) }),
    ] as never);
    const outcome = await runRenewalCycle();
    expect(outcome.reminded).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("does not text twice for the same period", async () => {
    vi.mocked(prisma.business.findMany).mockResolvedValue([
      business({ renewalReminder7At: new Date() }),
    ] as never);
    const outcome = await runRenewalCycle();
    expect(send).not.toHaveBeenCalled();
    expect(outcome.reminded).toBe(0);
  });
});

describe("grace and downgrade", () => {
  it("keeps the plan during the grace period", async () => {
    vi.mocked(prisma.business.findMany).mockResolvedValue([
      business({ planRenewsAt: new Date(Date.now() - 1 * DAY) }),
    ] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { phone: "+255745114431", language: "SW" },
    ] as never);

    const outcome = await runRenewalCycle();
    expect(outcome.downgraded).toBe(0);
    expect(prisma.business.update).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ plan: "FREE" }) }),
    );
  });

  it("returns the shop to Free after three days and tells the owner", async () => {
    vi.mocked(prisma.business.findMany).mockResolvedValue([
      business({ planRenewsAt: new Date(Date.now() - 4 * DAY) }),
    ] as never);
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { phone: "+255745114431", language: "EN" },
    ] as never);

    const outcome = await runRenewalCycle();
    expect(outcome.downgraded).toBe(1);
    expect(prisma.business.update).toHaveBeenCalledWith({
      where: { id: "b1" },
      data: expect.objectContaining({ plan: "FREE", planRenewsAt: null }),
    });
    const text = String(send.mock.lastCall?.[0].body);
    expect(text).toContain("grace period");
    expect(text).toContain("Free");
  });
});
