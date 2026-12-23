import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcryptjs";

const mocks = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const headers = new Map<string, string>();
  return {
    jar,
    headers,
    adminSession: {
      findUnique: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
    },
    adminUser: { findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), count: vi.fn() },
    adminLoginAttempt: { count: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
    adminAuditLog: { create: vi.fn() },
    cookieSet: vi.fn(),
    cookieDelete: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (key: string) => (mocks.jar.has(key) ? { value: mocks.jar.get(key) } : undefined),
    set: mocks.cookieSet,
    delete: mocks.cookieDelete,
  }),
  headers: async () => ({ get: (key: string) => mocks.headers.get(key) ?? null }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error("REDIRECT:" + path);
  },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    adminSession: mocks.adminSession,
    adminUser: mocks.adminUser,
    adminLoginAttempt: mocks.adminLoginAttempt,
    adminAuditLog: mocks.adminAuditLog,
  },
}));

import {
  ADMIN_CONSOLE_COOKIE,
  getAdminActor,
  hashAdminToken,
  isAdminLoginRateLimited,
  newAdminSessionToken,
  recordAdminLoginFailure,
  verifyAdminStepUp,
} from "@/lib/admin/auth";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.jar.clear();
  mocks.headers.clear();
  mocks.adminSession.update.mockResolvedValue({});
  mocks.adminSession.updateMany.mockResolvedValue({ count: 0 });
  mocks.adminLoginAttempt.deleteMany.mockResolvedValue({ count: 0 });
  mocks.adminLoginAttempt.count.mockResolvedValue(0);
});

describe("isolated admin authentication", () => {
  it("does not treat a tenant session cookie as an admin session", async () => {
    mocks.jar.set("kredoo_session", "tenant-session-token");
    const actor = await getAdminActor();
    expect(actor).toBeNull();
    expect(mocks.adminSession.findUnique).not.toHaveBeenCalled();
  });

  it("requires the dedicated admin cookie and an active admin with a valid role", async () => {
    mocks.jar.set(ADMIN_CONSOLE_COOKIE, "admin-token");
    mocks.adminSession.findUnique.mockResolvedValue({
      id: "session-1",
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      admin: {
        id: "admin-1",
        email: "support@example.test",
        name: "Support",
        role: "SUPPORT_AGENT",
        active: true,
      },
    });
    const actor = await getAdminActor();
    expect(actor).toMatchObject({
      id: "admin-1",
      role: "SUPPORT_AGENT",
      sessionId: "session-1",
    });
    expect(mocks.adminSession.update).toHaveBeenCalled();

    mocks.adminSession.findUnique.mockResolvedValue({
      id: "session-2",
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      admin: {
        id: "admin-2",
        email: "x@example.test",
        name: "X",
        role: "TENANT_ADMIN",
        active: true,
      },
    });
    expect(await getAdminActor()).toBeNull();
  });

  it("rejects expired or revoked sessions", async () => {
    mocks.jar.set(ADMIN_CONSOLE_COOKIE, "admin-token");
    const base = {
      id: "session-1",
      admin: {
        id: "admin-1",
        email: "a@example.test",
        name: "A",
        role: "PLATFORM_OWNER",
        active: true,
      },
    };
    mocks.adminSession.findUnique.mockResolvedValue({
      ...base,
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    expect(await getAdminActor()).toBeNull();
    mocks.adminSession.findUnique.mockResolvedValue({
      ...base,
      revokedAt: null,
      expiresAt: new Date(Date.now() - 60_000),
    });
    expect(await getAdminActor()).toBeNull();
  });

  it("hashes session tokens before storage and throttles repeated failures per account", async () => {
    const first = newAdminSessionToken();
    const second = newAdminSessionToken();
    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).toBe(hashAdminToken(first.token));
    expect(first.tokenHash).not.toBe(first.token);

    mocks.adminLoginAttempt.count.mockResolvedValue(4);
    expect(await isAdminLoginRateLimited("owner@example.test")).toBe(false);
    mocks.adminLoginAttempt.count.mockResolvedValue(5);
    expect(await isAdminLoginRateLimited("owner@example.test")).toBe(true);

    mocks.adminLoginAttempt.create.mockResolvedValue({});
    await recordAdminLoginFailure("Owner@Example.Test");
    const keyHash = mocks.adminLoginAttempt.create.mock.calls[0][0].data.keyHash;
    expect(keyHash).not.toContain("owner");
    expect(keyHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("requires the current password for step-up operations", async () => {
    const passwordHash = bcrypt.hashSync("correct-step-up-password", 4);
    mocks.adminUser.findUnique.mockResolvedValue({ passwordHash, active: true });
    const actor = {
      id: "admin-1",
      email: "owner@example.test",
      name: "Owner",
      role: "PLATFORM_OWNER",
      sessionId: "session-1",
      timezone: "Africa/Dar_es_Salaam",
    };
    expect(await verifyAdminStepUp(actor, "correct-step-up-password")).toBe(true);
    expect(await verifyAdminStepUp(actor, "wrong")).toBe(false);
    expect(await verifyAdminStepUp(actor, "")).toBe(false);
    mocks.adminUser.findUnique.mockResolvedValue({ passwordHash, active: false });
    expect(await verifyAdminStepUp(actor, "correct-step-up-password")).toBe(false);
  });
});
