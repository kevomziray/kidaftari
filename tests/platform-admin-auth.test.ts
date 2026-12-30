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
    adminLoginChallenge: {
      findUnique: vi.fn(),
      updateMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    adminRecoveryCode: {
      findFirst: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
      createMany: vi.fn(),
      count: vi.fn(),
    },
    adminAuditLog: { create: vi.fn() },
    cookieSet: vi.fn(),
    cookieDelete: vi.fn(),
  };
});

vi.mock("server-only", () => ({}));
vi.mock("@/lib/crypto", () => ({
  encryptSecret: (value: string) => `enc:${value}`,
  decryptSecret: (value: string | null | undefined) =>
    value?.startsWith("enc:") ? value.slice(4) : null,
}));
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
    adminLoginChallenge: mocks.adminLoginChallenge,
    adminRecoveryCode: mocks.adminRecoveryCode,
  },
}));

import {
  ADMIN_CONSOLE_COOKIE,
  ADMIN_STEP_UP_COOKIE,
  clearAdminStepUpCookie,
  createAdminLoginChallenge,
  generateAndStoreAdminRecoveryCodes,
  getAdminActor,
  getAdminLoginChallenge,
  grantAdminStepUp,
  hasRecentAdminStepUp,
  hashAdminToken,
  isAdminLoginRateLimited,
  isAdminMfaRateLimited,
  newAdminSessionToken,
  recordAdminLoginFailure,
  recordAdminMfaFailure,
  requireAdminPage,
  verifyAdminRecoveryCode,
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
  mocks.adminLoginChallenge.updateMany.mockResolvedValue({ count: 0 });
  mocks.adminLoginChallenge.create.mockResolvedValue({});
  mocks.adminRecoveryCode.deleteMany.mockResolvedValue({ count: 0 });
  mocks.adminRecoveryCode.createMany.mockResolvedValue({ count: 10 });
  mocks.adminRecoveryCode.updateMany.mockResolvedValue({ count: 1 });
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
        mfaEnabled: true,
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
      mfaEnabled: true,
    };
    expect(await verifyAdminStepUp(actor, "correct-step-up-password")).toBe(true);
    expect(await verifyAdminStepUp(actor, "wrong")).toBe(false);
    expect(await verifyAdminStepUp(actor, "")).toBe(false);
    mocks.adminUser.findUnique.mockResolvedValue({ passwordHash, active: false });
    expect(await verifyAdminStepUp(actor, "correct-step-up-password")).toBe(false);
  });
});
describe("admin MFA challenge and recovery", () => {
  it("stores only a hash of the second-factor cookie and expires older challenges", async () => {
    await createAdminLoginChallenge("admin-1", { ipAddress: "1.2.3.4", userAgent: "Test" });
    expect(mocks.adminLoginChallenge.updateMany).toHaveBeenCalledWith({
      where: { adminId: "admin-1", usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    const stored = mocks.adminLoginChallenge.create.mock.calls[0][0].data;
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.tokenHash).not.toContain("admin-1");
    const cookieToken = mocks.cookieSet.mock.calls[0][1];
    expect(cookieToken).not.toBe(stored.tokenHash);
    expect(mocks.cookieSet).toHaveBeenCalledWith(
      "kredoo_platform_mfa",
      expect.any(String),
      expect.objectContaining({ httpOnly: true, path: "/", sameSite: "lax" }),
    );
  });

  it("rejects missing, used, expired or MFA-disabled challenges", async () => {
    expect(await getAdminLoginChallenge()).toBeNull();
    mocks.jar.set("kredoo_platform_mfa", "challenge-token");
    mocks.adminLoginChallenge.findUnique.mockResolvedValue(null);
    expect(await getAdminLoginChallenge()).toBeNull();

    const base = {
      id: "challenge-1",
      adminId: "admin-1",
      attempts: 0,
      usedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      admin: {
        id: "admin-1",
        email: "a@example.test",
        name: "A",
        role: "PLATFORM_OWNER",
        active: true,
        mfaEnabled: true,
      },
    };
    mocks.adminLoginChallenge.findUnique.mockResolvedValue(base);
    expect(await getAdminLoginChallenge()).toMatchObject({ id: "challenge-1" });

    mocks.adminLoginChallenge.findUnique.mockResolvedValue({
      ...base,
      admin: { ...base.admin, mfaEnabled: false },
    });
    expect(await getAdminLoginChallenge()).toBeNull();
    mocks.adminLoginChallenge.findUnique.mockResolvedValue({ ...base, attempts: 5 });
    expect(await getAdminLoginChallenge()).toBeNull();
  });

  it("consumes recovery codes once and stores only hashes", async () => {
    mocks.adminRecoveryCode.findFirst.mockResolvedValue({ id: "code-row" });
    expect(await verifyAdminRecoveryCode("admin-1", "ABCD-EFGH-IJKL-MNOP")).toBe(true);
    expect(mocks.adminRecoveryCode.updateMany).toHaveBeenCalledWith({
      where: { id: "code-row", usedAt: null },
      data: { usedAt: expect.any(Date) },
    });
    mocks.adminRecoveryCode.updateMany.mockResolvedValue({ count: 0 });
    expect(await verifyAdminRecoveryCode("admin-1", "ABCD-EFGH-IJKL-MNOP")).toBe(false);
    mocks.adminRecoveryCode.findFirst.mockResolvedValue(null);
    expect(await verifyAdminRecoveryCode("admin-1", "ABCD-EFGH-IJKL-MNOP")).toBe(false);

    const codes = await generateAndStoreAdminRecoveryCodes("admin-1");
    expect(codes).toHaveLength(10);
    const stored = mocks.adminRecoveryCode.createMany.mock.calls[0][0].data;
    expect(stored).toHaveLength(10);
    for (const code of codes) {
      expect(JSON.stringify(stored)).not.toContain(code);
    }
    expect(stored[0].codeHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
describe("admin MFA throttling", () => {
  it("throttles second-factor failures independently from password failures", async () => {
    mocks.adminLoginAttempt.count.mockResolvedValue(5);
    expect(await isAdminMfaRateLimited("owner@example.test")).toBe(true);

    mocks.adminLoginAttempt.create.mockResolvedValue({});
    await recordAdminLoginFailure("owner@example.test");
    await recordAdminMfaFailure("owner@example.test");
    const hashes = mocks.adminLoginAttempt.create.mock.calls.map(
      (call) => call[0].data.keyHash as string,
    );
    expect(hashes).toHaveLength(2);
    expect(hashes[0]).not.toBe(hashes[1]);
    for (const hash of hashes) {
      expect(hash).not.toContain("owner");
      expect(hash).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
describe("enforced MFA", () => {
  it("redirects an admin without MFA to forced MFA setup", async () => {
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
        mfaEnabled: false,
      },
    });
    await expect(requireAdminPage("businesses:read")).rejects.toThrow(
      "REDIRECT:/platform-admin/mfa",
    );
  });
});

describe("admin step-up window", () => {
  const actor = {
    id: "admin-1",
    email: "owner@example.test",
    name: "Owner",
    role: "PLATFORM_OWNER",
    sessionId: "session-1",
    timezone: "Africa/Dar_es_Salaam",
    mfaEnabled: true,
  };

  it("issues a session-bound step-up cookie and clears it on sign-out", async () => {
    await grantAdminStepUp(actor);
    const [name, value, options] = mocks.cookieSet.mock.calls[0];
    expect(name).toBe(ADMIN_STEP_UP_COOKIE);
    expect(value).toMatch(/^enc:/);
    expect(options).toEqual(
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
    );

    mocks.jar.set(ADMIN_STEP_UP_COOKIE, value);
    expect(await hasRecentAdminStepUp(actor)).toBe(true);
    expect(await hasRecentAdminStepUp({ ...actor, sessionId: "other-session" })).toBe(false);
    expect(await hasRecentAdminStepUp({ ...actor, sessionId: "session-1" })).toBe(true);

    mocks.jar.delete(ADMIN_STEP_UP_COOKIE);
    expect(await hasRecentAdminStepUp(actor)).toBe(false);

    await clearAdminStepUpCookie();
    expect(mocks.cookieDelete).toHaveBeenCalledWith(ADMIN_STEP_UP_COOKIE);
  });
});
