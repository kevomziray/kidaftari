import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({ AUTH_SECRET: "test-secret-value" }) }));
vi.mock("@/lib/sms", () => ({ getSmsProvider: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findFirst: vi.fn(), update: vi.fn() },
    userSession: { updateMany: vi.fn() },
    passwordResetToken: {
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findFirst: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import { getSmsProvider } from "@/lib/sms";
import { prisma } from "@/lib/prisma";
import { requestPasswordReset, resetPassword } from "@/lib/password-reset";

const user = { id: "user-1", name: "Kelvin", phone: "+255745114431", email: null };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => unknown) =>
    callback(prisma)) as never);
  vi.mocked(getSmsProvider).mockReturnValue({
    name: "MOCK",
    send: vi.fn().mockResolvedValue({ providerMessageId: "mock-1" }),
  } as never);
});

describe("password reset", () => {
  it("stores a hashed code and texts it to the account phone", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(user as never);
    vi.mocked(prisma.passwordResetToken.create).mockResolvedValue({} as never);

    const result = await requestPasswordReset("0745114431");

    expect(result).toEqual({ sent: true, channel: "sms" });
    const created = vi.mocked(prisma.passwordResetToken.create).mock.calls[0][0] as {
      data: { tokenHash: string; expiresAt: Date };
    };
    expect(created.data.tokenHash).toHaveLength(64);
    expect(created.data.expiresAt.getTime()).toBeGreaterThan(Date.now());

    const send = vi.mocked(getSmsProvider().send);
    expect(send).toHaveBeenCalledOnce();
    expect(String(send.mock.calls[0][0].body)).toMatch(/\d{6}/);
  });

  it("does not reveal whether an account exists", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(null);
    await expect(requestPasswordReset("0700000000")).resolves.toEqual({
      sent: true,
      channel: "none",
    });
    expect(getSmsProvider).not.toHaveBeenCalled();
    expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
  });

  it("refuses email-only accounts, which have no SMS channel", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue({ ...user, phone: null } as never);
    await expect(requestPasswordReset("owner@example.test")).resolves.toEqual({
      sent: false,
      channel: "email-only",
    });
  });

  it("counts a wrong code without changing the password", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(user as never);
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue({
      id: "token-1",
      tokenHash: "a".repeat(64),
      attempts: 0,
    } as never);

    const result = await resetPassword("0745114431", "000000", "NewPassword123");
    expect(result).toEqual({ ok: false, reason: "invalid" });
    expect(prisma.passwordResetToken.update).toHaveBeenCalledWith({
      where: { id: "token-1" },
      data: { attempts: { increment: 1 } },
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("rejects a code that has expired or been used", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(user as never);
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue(null);
    await expect(resetPassword("0745114431", "123456", "NewPassword123")).resolves.toEqual({
      ok: false,
      reason: "expired",
    });
  });

  it("locks a code after five wrong attempts", async () => {
    vi.mocked(prisma.user.findFirst).mockResolvedValue(user as never);
    vi.mocked(prisma.passwordResetToken.findFirst).mockResolvedValue({
      id: "token-1",
      tokenHash: "a".repeat(64),
      attempts: 5,
    } as never);
    await expect(resetPassword("0745114431", "123456", "NewPassword123")).resolves.toEqual({
      ok: false,
      reason: "locked",
    });
  });
});
