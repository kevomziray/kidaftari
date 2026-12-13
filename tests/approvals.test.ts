import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: vi.fn() } } }));
vi.mock("@/lib/sms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sms")>();
  return { ...actual, getSmsProvider: vi.fn() };
});

import { notifyOwnerOfApproval } from "@/lib/approvals";
import { getSmsProvider, finalNoticeText } from "@/lib/sms";
import { prisma } from "@/lib/prisma";

const send = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  send.mockResolvedValue({ providerMessageId: "mock" });
  vi.mocked(getSmsProvider).mockReturnValue({ name: "MOCK", send } as never);
});

describe("final notice", () => {
  it("reads as a last notice in Swahili", () => {
    const text = finalNoticeText("SW", "Kelvin Shop", "Neema", 12_000, new Date("2026-12-01"));
    expect(text).toContain("limechelewa");
    expect(text).toContain("12,000");
    expect(text).toContain("leo");
  });

  it("reads as a last notice in English", () => {
    const text = finalNoticeText("EN", "Kelvin Shop", "Neema", 12_000, new Date("2026-12-01"));
    expect(text).toContain("overdue");
    expect(text).toContain("pay today");
  });
});

describe("owner approval notification", () => {
  it("texts every active owner with a phone number", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { phone: "+255745114431" },
      { phone: "+255700000000" },
    ] as never);

    await notifyOwnerOfApproval({
      businessId: "b1",
      customerName: "Neema Juma",
      amountTzs: 25_000,
      requestedByName: "Amina",
    });

    expect(send).toHaveBeenCalledTimes(2);
    const body = String(send.mock.calls[0][0].body);
    expect(body).toContain("Amina");
    expect(body).toContain("Neema Juma");
    expect(body).toContain("25,000");
  });

  it("does nothing when the owner has no phone number", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    await notifyOwnerOfApproval({
      businessId: "b1",
      customerName: "Neema",
      amountTzs: 1000,
      requestedByName: "Amina",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("never throws when the provider fails", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ phone: "+255745114431" }] as never);
    send.mockRejectedValue(new Error("network down"));
    await expect(
      notifyOwnerOfApproval({
        businessId: "b1",
        customerName: "Neema",
        amountTzs: 1000,
        requestedByName: "Amina",
      }),
    ).resolves.toBeUndefined();
  });
});
