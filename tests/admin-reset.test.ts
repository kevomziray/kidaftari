import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ AUTH_SECRET: "test-secret-value" }) }));
vi.mock("@/lib/sms", () => ({ getSmsProvider: vi.fn() }));
vi.mock("@/lib/platform-auth", () => ({ writePlatformAudit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    platformAdmin: { findFirst: vi.fn(), update: vi.fn() },
    platformResetCode: {
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    platformSession: { updateMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

import { getSmsProvider } from "@/lib/sms";
import { prisma } from "@/lib/prisma";
import { requestAdminReset, resetAdminPassword } from "@/lib/platform-reset";

const admin = { id: "admin-1", email: "admin@avast.co.tz", phone: "+255745114431" };
const send = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => unknown) =>
    callback(prisma)) as never);
  send.mockResolvedValue({ providerMessageId: "mock" });
  vi.mocked(getSmsProvider).mockReturnValue({ name: "MOCK", send } as never);
  vi.mocked(prisma.platformResetCode.create).mockResolvedValue({} as never);
});

describe("admin reset request", () => {
  it("texts a code when a recovery phone exists", async () => {
    vi.mocked(prisma.platformAdmin.findFirst).mockResolvedValue(admin as never);
    await expect(requestAdminReset("admin@avast.co.tz")).resolves.toEqual({
      requested: true,
      channel: "sms",
    });
    expect(send).toHaveBeenCalledOnce();
    expect(String(send.mock.calls[0][0].body)).toMatch(/\d{6}/);
  });

  it("asks the operator to generate a code when there is no phone", async () => {
    vi.mocked(prisma.platformAdmin.findFirst).mockResolvedValue({ ...admin, phone: null } as never);
    await expect(requestAdminReset("admin@avast.co.tz")).resolves.toEqual({
      requested: false,
      channel: "server",
    });
    expect(send).not.toHaveBeenCalled();
  });

  it("does not reveal unknown admins", async () => {
    vi.mocked(prisma.platformAdmin.findFirst).mockResolvedValue(null);
    await expect(requestAdminReset("nobody@example.test")).resolves.toEqual({
      requested: true,
      channel: "none",
    });
  });
});

describe("admin reset completion", () => {
  it("counts a wrong code", async () => {
    vi.mocked(prisma.platformAdmin.findFirst).mockResolvedValue(admin as never);
    vi.mocked(prisma.platformResetCode.findFirst).mockResolvedValue({
      id: "code-1",
      codeHash: "a".repeat(64),
      attempts: 0,
    } as never);

    await expect(
      resetAdminPassword("admin@avast.co.tz", "000000", "NewPassword1"),
    ).resolves.toEqual({ ok: false, reason: "invalid" });
    expect(prisma.platformResetCode.update).toHaveBeenCalledWith({
      where: { id: "code-1" },
      data: { attempts: { increment: 1 } },
    });
    expect(prisma.platformAdmin.update).not.toHaveBeenCalled();
  });

  it("rejects an expired code", async () => {
    vi.mocked(prisma.platformAdmin.findFirst).mockResolvedValue(admin as never);
    vi.mocked(prisma.platformResetCode.findFirst).mockResolvedValue(null);
    await expect(
      resetAdminPassword("admin@avast.co.tz", "123456", "NewPassword1"),
    ).resolves.toEqual({ ok: false, reason: "expired" });
  });
});
