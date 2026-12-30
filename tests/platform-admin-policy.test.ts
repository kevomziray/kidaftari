import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const createAudit = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { adminAuditLog: { create: createAudit } },
}));

import {
  ADMIN_ROLE_IDS,
  hasAdminPermission,
  isAdminRole,
  permissionsForRole,
} from "@/lib/admin/roles";
import {
  estimateMonthlyPlanValueTzs,
  paidConversionRate,
  smsDeliveryRate,
} from "@/lib/admin/metrics";
import { formatPercent, maskPhone, shortReference } from "@/lib/admin/format";
import { redactForAudit, writeAdminAudit } from "@/lib/admin/audit";

describe("platform admin RBAC", () => {
  it("grants the Platform Owner every permission and denies unknown roles", () => {
    expect(isAdminRole("PLATFORM_OWNER")).toBe(true);
    expect(isAdminRole("SUPERUSER")).toBe(false);
    for (const permission of [
      "overview:read",
      "businesses:read",
      "billing:read",
      "audit:read",
      "admins:manage",
      "support:approve",
      "settings:write",
    ] as const) {
      expect(hasAdminPermission("PLATFORM_OWNER", permission)).toBe(true);
      expect(hasAdminPermission("UNKNOWN", permission)).toBe(false);
    }
    expect(permissionsForRole("UNKNOWN")).toEqual([]);
  });

  it("keeps roles least-privileged", () => {
    expect(hasAdminPermission("SUPPORT_AGENT", "businesses:read")).toBe(true);
    expect(hasAdminPermission("SUPPORT_AGENT", "support:write")).toBe(true);
    expect(hasAdminPermission("SUPPORT_AGENT", "audit:read")).toBe(false);
    expect(hasAdminPermission("SUPPORT_AGENT", "admins:manage")).toBe(false);
    expect(hasAdminPermission("FINANCE_ADMIN", "billing:read")).toBe(true);
    expect(hasAdminPermission("FINANCE_ADMIN", "notes:write")).toBe(false);
    expect(hasAdminPermission("FINANCE_ADMIN", "billing:manage")).toBe(true);
    expect(hasAdminPermission("FINANCE_ADMIN", "businesses:manage")).toBe(true);
    expect(hasAdminPermission("FINANCE_ADMIN", "payments:manage")).toBe(true);
    expect(hasAdminPermission("FINANCE_ADMIN", "catalogue:write")).toBe(false);
    expect(hasAdminPermission("CUSTOMER_OPS", "catalogue:write")).toBe(true);
    expect(hasAdminPermission("CUSTOMER_OPS", "referrals:manage")).toBe(true);
    expect(hasAdminPermission("CUSTOMER_OPS", "payments:manage")).toBe(false);
    expect(hasAdminPermission("SMS_OPS", "sms:read")).toBe(true);
    expect(hasAdminPermission("SMS_OPS", "sms:manage")).toBe(true);
    expect(hasAdminPermission("SMS_OPS", "businesses:manage")).toBe(false);
    expect(hasAdminPermission("SMS_OPS", "audit:read")).toBe(false);
    expect(hasAdminPermission("SECURITY_AUDITOR", "audit:read")).toBe(true);
    expect(hasAdminPermission("SECURITY_AUDITOR", "notes:write")).toBe(false);
    expect(hasAdminPermission("SECURITY_AUDITOR", "catalogue:read")).toBe(true);
    expect(hasAdminPermission("SECURITY_AUDITOR", "catalogue:write")).toBe(false);
    expect(hasAdminPermission("INTEGRATION_ADMIN", "health:read")).toBe(true);
    expect(hasAdminPermission("INTEGRATION_ADMIN", "payments:manage")).toBe(true);
    expect(hasAdminPermission("INTEGRATION_ADMIN", "email:manage")).toBe(true);
    expect(hasAdminPermission("INTEGRATION_ADMIN", "businesses:manage")).toBe(false);
    expect(hasAdminPermission("INTEGRATION_ADMIN", "support:write")).toBe(false);
    // Only the Platform Owner can manage admins and approve support requests.
    for (const role of ADMIN_ROLE_IDS) {
      if (role === "PLATFORM_OWNER") continue;
      expect(hasAdminPermission(role, "admins:manage")).toBe(false);
      expect(hasAdminPermission(role, "support:approve")).toBe(false);
    }
  });
});

describe("platform metrics and masking", () => {
  it("estimates monthly plan value, conversion and delivery rate conservatively", () => {
    const now = new Date("2026-12-23T10:00:00Z");
    expect(estimateMonthlyPlanValueTzs("FREE", null, now)).toBe(0);
    expect(estimateMonthlyPlanValueTzs("STARTER", new Date("2027-01-20T00:00:00Z"), now)).toBe(
      8_000,
    );
    expect(estimateMonthlyPlanValueTzs("STARTER", new Date("2027-12-23T00:00:00Z"), now)).toBe(
      Math.round(80_000 / 12),
    );
    expect(paidConversionRate(5, 0)).toBeNull();
    expect(paidConversionRate(2, 8)).toBe(0.25);
    expect(smsDeliveryRate(0, 0, 0)).toBeNull();
    expect(smsDeliveryRate(8, 2, 0)).toBe(0.8);
  });

  it("masks phone numbers and shortens references", () => {
    expect(maskPhone("+255712345678")).toBe("•••• 5678");
    expect(maskPhone(null)).toBe("—");
    expect(shortReference("abcdefghijklmnopqrstuvwxyz")).toBe("abcdefgh…wxyz");
    expect(formatPercent(1, 4)).toBe("25.0%");
  });
});

describe("admin audit safety", () => {
  it("redacts secrets from audit snapshots", () => {
    expect(
      redactForAudit({
        password: "secret",
        nested: { apiKey: "abc", token: "x", status: "APPROVED" },
        list: [{ authorization: "Bearer x" }],
      }),
    ).toEqual({
      password: "[redacted]",
      nested: { apiKey: "[redacted]", token: "[redacted]", status: "APPROVED" },
      list: [{ authorization: "[redacted]" }],
    });
  });

  it("writes redacted audit rows and has no update/delete helper", async () => {
    createAudit.mockResolvedValue({});
    await writeAdminAudit({
      actor: { id: "admin-1", email: "owner@example.test", role: "PLATFORM_OWNER" },
      action: "ADMIN_ROLE_CHANGED",
      targetType: "admin_user",
      targetId: "admin-2",
      before: { role: "SUPPORT_AGENT", password: "must-not-leak" },
      after: { role: "FINANCE_ADMIN" },
    });
    const data = createAudit.mock.calls[0][0].data;
    expect(data.action).toBe("ADMIN_ROLE_CHANGED");
    expect(data.actorEmail).toBe("owner@example.test");
    expect(data.before).toEqual({ role: "SUPPORT_AGENT", password: "[redacted]" });
    expect(JSON.stringify(data)).not.toContain("must-not-leak");
    expect(data.after).toEqual({ role: "FINANCE_ADMIN" });

    const source = fs.readFileSync(path.join(process.cwd(), "lib", "admin", "audit.ts"), "utf8");
    expect(source).not.toContain("adminAuditLog.update");
    expect(source).not.toContain("adminAuditLog.delete");
    expect(source).not.toContain("adminAuditLog.upsert");
  });
});

describe("admin migration isolation", () => {
  const migration = fs.readFileSync(
    path.join(
      process.cwd(),
      "prisma",
      "migrations",
      "20261223150000_platform_admin_console",
      "migration.sql",
    ),
    "utf8",
  );

  it("creates only admin-prefixed tables and never alters core tables", () => {
    const created = [...migration.matchAll(/CREATE TABLE "([^"]+)"/g)].map((match) => match[1]);
    expect(created.length).toBeGreaterThan(0);
    expect(created.every((table) => table.startsWith("admin_"))).toBe(true);
    const altered = [...migration.matchAll(/ALTER TABLE "([^"]+)"/g)].map((match) => match[1]);
    expect(altered.every((table) => table.startsWith("admin_"))).toBe(true);
    expect(migration).not.toMatch(/CREATE TABLE[^;]*"(Business|User|Customer|Payment)"/);
  });

  it("makes the audit log append-only at the database layer", () => {
    expect(migration).toContain('CREATE TRIGGER "admin_audit_logs_no_update_delete"');
    expect(migration).toContain('CREATE TRIGGER "admin_audit_logs_no_truncate"');
    expect(migration).toContain("admin_audit_logs is append-only");
    expect(migration).toContain("ENABLE ROW LEVEL SECURITY");
  });

  it("keeps the MFA migration limited to admin tables and columns", () => {
    const mfaMigration = fs.readFileSync(
      path.join(
        process.cwd(),
        "prisma",
        "migrations",
        "20261223160000_platform_admin_mfa",
        "migration.sql",
      ),
      "utf8",
    );
    expect(mfaMigration).toContain('ALTER TABLE "admin_users" ADD COLUMN');
    const altered = [...mfaMigration.matchAll(/ALTER TABLE "([^"]+)"/g)].map((match) => match[1]);
    expect(altered.length).toBeGreaterThan(0);
    expect(altered.every((table) => table.startsWith("admin_"))).toBe(true);
    const created = [...mfaMigration.matchAll(/CREATE TABLE "([^"]+)"/g)].map((match) => match[1]);
    expect(created.sort()).toEqual(["admin_login_challenges", "admin_recovery_codes"]);
    expect(mfaMigration).toContain("ENABLE ROW LEVEL SECURITY");
    expect(mfaMigration).not.toMatch(/ALTER TABLE[^;]*"(Business|User|Customer|Payment)"/);
  });
});
