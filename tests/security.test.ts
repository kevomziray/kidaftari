import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Map()) }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findMany: vi.fn() } } }));
vi.mock("@/lib/sms", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sms")>();
  return { ...actual, getSmsProvider: vi.fn() };
});

import { deviceLabel } from "@/lib/device";
import { notifyOwnerOfNewDevice } from "@/lib/security-notifications";
import { getSmsProvider } from "@/lib/sms";
import { prisma } from "@/lib/prisma";

const send = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  send.mockResolvedValue({ providerMessageId: "mock" });
  vi.mocked(getSmsProvider).mockReturnValue({ name: "MOCK", send } as never);
});

describe("device labels", () => {
  it("names common devices readably", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe("iPhone");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14)")).toBe("Android phone");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0)")).toBe("Windows computer");
    expect(deviceLabel(null)).toBe("Unknown device");
  });
});

describe("new device alert", () => {
  it("texts the owner, naming the staff member and device", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ phone: "+255745114431" }] as never);

    await notifyOwnerOfNewDevice({
      businessId: "b1",
      userId: "staff-1",
      staffName: "Amina",
      userAgent: "Mozilla/5.0 (iPhone)",
    });

    expect(send).toHaveBeenCalledOnce();
    const body = String(send.mock.calls[0][0].body);
    expect(body).toContain("Amina");
    expect(body).toContain("iPhone");
  });

  it("does nothing when no owner has a phone number", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as never);
    await notifyOwnerOfNewDevice({
      businessId: "b1",
      userId: "staff-1",
      staffName: "Amina",
      userAgent: null,
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("never breaks sign-in when the provider fails", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([{ phone: "+255745114431" }] as never);
    send.mockRejectedValue(new Error("offline"));
    await expect(
      notifyOwnerOfNewDevice({
        businessId: "b1",
        userId: "staff-1",
        staffName: "Amina",
        userAgent: null,
      }),
    ).resolves.toBeUndefined();
  });
});
