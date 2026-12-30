import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";

const mocks = vi.hoisted(() => ({
  getAdminActor: vi.fn(),
  hasRecentAdminStepUp: vi.fn(),
  writeAdminAudit: vi.fn(async () => undefined),
  adminRequestMeta: vi.fn(async () => ({})),
  businessExists: vi.fn(),
  adminUser: { findUnique: vi.fn(), create: vi.fn() },
  assertSameOrigin: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/csrf", () => ({ assertSameOrigin: mocks.assertSameOrigin }));
vi.mock("@/lib/prisma", () => ({ prisma: { adminUser: mocks.adminUser } }));
vi.mock("@/lib/admin/data", () => ({ businessExists: mocks.businessExists }));
vi.mock("@/lib/admin/audit", () => ({
  adminRequestMeta: mocks.adminRequestMeta,
  writeAdminAudit: mocks.writeAdminAudit,
}));
vi.mock("@/lib/admin/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/admin/auth")>();
  return {
    ...actual,
    getAdminActor: mocks.getAdminActor,
    hasRecentAdminStepUp: mocks.hasRecentAdminStepUp,
  };
});

import { createAdminAccountAction } from "@/app/platform-admin/actions";

function form(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

function ownerActor() {
  return {
    id: "admin-1",
    email: "owner@example.test",
    name: "Owner",
    role: "PLATFORM_OWNER",
    sessionId: "session-1",
    timezone: "Africa/Dar_es_Salaam",
    mfaEnabled: true,
  };
}

const validInput = {
  name: "Finance Admin",
  email: "Finance@Avast.co.tz",
  phone: "0712 345 678",
  role: "FINANCE_ADMIN",
  password: "a-strong-password-123",
  confirmPassword: "a-strong-password-123",
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAdminActor.mockResolvedValue(ownerActor());
  mocks.hasRecentAdminStepUp.mockResolvedValue(true);
  mocks.assertSameOrigin.mockResolvedValue(undefined);
  mocks.adminUser.findUnique.mockResolvedValue(null);
  mocks.adminUser.create.mockResolvedValue({
    id: "new-admin",
    email: "finance@avast.co.tz",
    role: "FINANCE_ADMIN",
  });
});

describe("admin account creation", () => {
  it("creates an active non-MFA admin with a hashed password and audits it", async () => {
    const state = await createAdminAccountAction({}, form(validInput));
    expect(state.success).toBe(true);
    const data = mocks.adminUser.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      name: "Finance Admin",
      email: "finance@avast.co.tz",
      phone: "0712 345 678",
      role: "FINANCE_ADMIN",
      active: true,
      mfaEnabled: false,
    });
    expect(data.passwordHash).not.toBe(validInput.password);
    expect(await bcrypt.compare(validInput.password, data.passwordHash)).toBe(true);
    expect(mocks.writeAdminAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ADMIN_ACCOUNT_CREATED",
        targetType: "admin_user",
        targetId: "new-admin",
      }),
    );
  });

  it("requires admin-management permission and a recent password step-up", async () => {
    mocks.getAdminActor.mockResolvedValue({ ...ownerActor(), role: "SUPPORT_AGENT" });
    const denied = await createAdminAccountAction({}, form(validInput));
    expect(denied.message).toMatch(/permission/i);
    expect(mocks.adminUser.create).not.toHaveBeenCalled();

    mocks.getAdminActor.mockResolvedValue(ownerActor());
    mocks.hasRecentAdminStepUp.mockResolvedValue(false);
    const locked = await createAdminAccountAction({}, form(validInput));
    expect(locked.message).toMatch(/unlock/i);
    expect(mocks.adminUser.create).not.toHaveBeenCalled();
  });

  it("rejects duplicate emails, short passwords and mismatched confirmation", async () => {
    mocks.adminUser.findUnique.mockResolvedValue({ id: "existing" });
    expect((await createAdminAccountAction({}, form(validInput))).message).toMatch(
      /already exists/i,
    );
    expect(mocks.adminUser.create).not.toHaveBeenCalled();

    mocks.adminUser.findUnique.mockResolvedValue(null);
    expect(
      (
        await createAdminAccountAction(
          {},
          form({ ...validInput, password: "short", confirmPassword: "short" }),
        )
      ).message,
    ).toMatch(/at least 12/i);
    expect(
      (
        await createAdminAccountAction(
          {},
          form({ ...validInput, confirmPassword: "different-password-123" }),
        )
      ).message,
    ).toMatch(/do not match/i);
    expect(mocks.adminUser.create).not.toHaveBeenCalled();
  });
});
