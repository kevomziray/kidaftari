import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminActor: vi.fn(),
  recordAdminAccessDenied: vi.fn(),
  listBusinessDirectory: vi.fn(),
  parseBusinessDirectoryFilters: vi.fn(),
  getAdminAuditLog: vi.fn(),
}));

vi.mock("@/lib/admin/auth", () => ({
  getAdminActor: mocks.getAdminActor,
  recordAdminAccessDenied: mocks.recordAdminAccessDenied,
}));
vi.mock("@/lib/admin/data", () => ({
  listBusinessDirectory: mocks.listBusinessDirectory,
  parseBusinessDirectoryFilters: mocks.parseBusinessDirectoryFilters,
  getAdminAuditLog: mocks.getAdminAuditLog,
  firstParam: (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value),
}));

import { GET as getBusinesses } from "@/app/api/platform-admin/businesses/route";
import { GET as getAudit } from "@/app/api/platform-admin/audit/route";

function actor(role: string) {
  return {
    id: "admin-1",
    email: "admin@example.test",
    name: "Admin",
    role,
    sessionId: "session-1",
    timezone: "Africa/Dar_es_Salaam",
    mfaEnabled: true,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAdminActor.mockResolvedValue(null);
  mocks.parseBusinessDirectoryFilters.mockReturnValue({
    q: "",
    plan: "",
    status: "all",
    location: "",
    page: 1,
  });
});

describe("admin API authorization", () => {
  it("returns 401 for an unauthenticated or tenant-only request", async () => {
    mocks.getAdminActor.mockResolvedValue(null);
    const response = await getBusinesses(
      new Request("http://localhost:3000/api/platform-admin/businesses"),
    );
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "unauthorized" });
    expect(mocks.listBusinessDirectory).not.toHaveBeenCalled();
  });

  it("requires enrolled MFA for admin APIs", async () => {
    mocks.getAdminActor.mockResolvedValue({ ...actor("FINANCE_ADMIN"), mfaEnabled: false });
    const response = await getBusinesses(
      new Request("http://localhost:3000/api/platform-admin/businesses"),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "mfa_required" });
    expect(mocks.listBusinessDirectory).not.toHaveBeenCalled();
  });

  it("enforces permissions server-side on direct API calls", async () => {
    mocks.getAdminActor.mockResolvedValue(actor("SUPPORT_AGENT"));
    const forbidden = await getAudit(new Request("http://localhost:3000/api/platform-admin/audit"));
    expect(forbidden.status).toBe(403);
    expect(mocks.recordAdminAccessDenied).toHaveBeenCalledWith(
      expect.objectContaining({ role: "SUPPORT_AGENT" }),
      "audit:read",
    );
    expect(mocks.getAdminAuditLog).not.toHaveBeenCalled();

    mocks.getAdminActor.mockResolvedValue(actor("UNKNOWN_ROLE"));
    const unknown = await getBusinesses(
      new Request("http://localhost:3000/api/platform-admin/businesses"),
    );
    expect(unknown.status).toBe(403);
  });

  it("returns a safe, masked business projection to an authorized role", async () => {
    mocks.getAdminActor.mockResolvedValue(actor("FINANCE_ADMIN"));
    mocks.listBusinessDirectory.mockResolvedValue({
      total: 1,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      rows: [
        {
          id: "11111111-1111-4111-8111-111111111111",
          businessName: "Duka",
          businessPhoneMasked: "•••• 5678",
          plan: "PRO",
          active: true,
          smsCredits: 3,
          planRenewsAt: null,
          onboardingCompletedAt: null,
          createdAt: new Date("2026-01-01T00:00:00Z"),
          ownerName: "Owner",
          ownerPhoneMasked: "•••• 3456",
          customerCount: 4,
          userCount: 1,
        },
      ],
    });
    const response = await getBusinesses(
      new Request("http://localhost:3000/api/platform-admin/businesses?q=duka&plan=pro"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = await response.json();
    expect(body.businesses[0]).toMatchObject({
      businessName: "Duka",
      businessPhone: "•••• 5678",
      ownerPhone: "•••• 3456",
      customerCount: 4,
    });
    expect(JSON.stringify(body)).not.toContain("+255");
    expect(JSON.stringify(body)).not.toContain('customers":[');
    expect(mocks.parseBusinessDirectoryFilters).toHaveBeenCalledWith({
      q: "duka",
      plan: "pro",
    });
  });

  it("allows the audit endpoint only for roles with audit permission", async () => {
    mocks.getAdminActor.mockResolvedValue(actor("SECURITY_AUDITOR"));
    mocks.getAdminAuditLog.mockResolvedValue({
      total: 0,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      rows: [],
    });
    const response = await getAudit(
      new Request("http://localhost:3000/api/platform-admin/audit?action=LOGIN"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getAdminAuditLog).toHaveBeenCalledWith({ action: "LOGIN", page: 1 });
  });
});
