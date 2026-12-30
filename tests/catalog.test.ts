import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/csrf", () => ({ assertSameOrigin: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error("REDIRECT:" + path);
  },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    catalogItem: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    product: { findMany: vi.fn(), createMany: vi.fn() },
    auditLog: { create: vi.fn() },
    adminAuditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@/lib/tenant", () => ({ requireActor: vi.fn() }));
vi.mock("@/lib/admin/auth", () => ({
  getAdminActor: vi.fn(),
  hasRecentAdminStepUp: vi.fn(),
  recordAdminAccessDenied: vi.fn(),
}));

import { importCatalogueItemsAction } from "@/app/actions/catalog-import";
import { createCatalogItemAction } from "@/app/platform-admin/catalogue-actions";
import { requireActor } from "@/lib/tenant";
import { getAdminActor, hasRecentAdminStepUp, recordAdminAccessDenied } from "@/lib/admin/auth";
import { prisma } from "@/lib/prisma";

const businessId = "10000000-0000-4000-8000-000000000001";
const userId = "20000000-0000-4000-8000-000000000001";
const catalogA = "30000000-0000-4000-8000-00000000000a";
const catalogB = "30000000-0000-4000-8000-00000000000b";
const catalogC = "30000000-0000-4000-8000-00000000000c";

function actor(role: "OWNER" | "STAFF") {
  return { user: { id: userId, role }, membership: { role }, business: { id: businessId } };
}

function form(entries: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    if (Array.isArray(value)) value.forEach((item) => data.append(key, item));
    else data.set(key, value);
  }
  return data;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prisma.$transaction).mockImplementation((async (callback: (tx: unknown) => unknown) =>
    callback(prisma)) as never);
  vi.mocked(getAdminActor).mockResolvedValue({
    id: "admin-1",
    email: "admin@example.test",
    name: "Admin",
    role: "PLATFORM_OWNER",
    sessionId: "session-1",
    timezone: "Africa/Dar_es_Salaam",
    mfaEnabled: true,
  } as never);
  vi.mocked(hasRecentAdminStepUp).mockResolvedValue(true);
});

describe("catalogue import", () => {
  it("refuses staff, who cannot manage products", async () => {
    vi.mocked(requireActor).mockResolvedValue(actor("STAFF") as never);
    await expect(importCatalogueItemsAction(form({ catalogItemId: catalogA }))).rejects.toThrow(
      /permission/i,
    );
    expect(prisma.product.createMany).not.toHaveBeenCalled();
  });

  it("skips items already linked or already named, and imports the rest unpriced", async () => {
    vi.mocked(requireActor).mockResolvedValue(actor("OWNER") as never);
    vi.mocked(prisma.catalogItem.findMany).mockResolvedValue([
      { id: catalogA, name: "Sugar", unit: "kg" },
      { id: catalogB, name: "Rice", unit: "kg" },
      { id: catalogC, name: "Soap", unit: "pcs" },
    ] as never);
    vi.mocked(prisma.product.findMany)
      .mockResolvedValueOnce([{ catalogItemId: catalogA }] as never)
      .mockResolvedValueOnce([{ name: "Rice" }] as never);
    vi.mocked(prisma.product.createMany).mockResolvedValue({ count: 1 } as never);

    await expect(
      importCatalogueItemsAction(form({ catalogItemId: [catalogA, catalogB, catalogC] })),
    ).rejects.toThrow("REDIRECT:/products?imported=1&skipped=2");

    const created = vi.mocked(prisma.product.createMany).mock.calls[0][0] as {
      data: { name: string; unitPrice: number | null }[];
    };
    expect(created.data).toHaveLength(1);
    expect(created.data[0]).toMatchObject({ name: "Soap", unit: "pcs", unitPrice: null });
    expect(prisma.adminAuditLog.create).not.toHaveBeenCalled();
  });

  it("rejects an empty selection", async () => {
    vi.mocked(requireActor).mockResolvedValue(actor("OWNER") as never);
    await expect(importCatalogueItemsAction(form({}))).rejects.toThrow(
      "REDIRECT:/products?import=empty",
    );
  });
});

describe("admin catalogue management", () => {
  it("creates an item and records a platform audit entry", async () => {
    vi.mocked(prisma.catalogItem.create).mockResolvedValue({
      id: catalogA,
      name: "Sugar",
    } as never);

    const state = await createCatalogItemAction(
      {},
      form({
        name: "Sugar",
        nameSw: "Sukari",
        aliases: "sukari, shugari",
        unit: "kg",
        category: "Food",
      }),
    );

    expect(state.success).toBe(true);
    const created = vi.mocked(prisma.catalogItem.create).mock.calls[0][0] as {
      data: { aliases: string[]; unit: string };
    };
    expect(created.data.aliases).toEqual(["sukari", "shugari"]);
    expect(created.data.unit).toBe("kg");
    expect(prisma.adminAuditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "CATALOG_ITEM_CREATED",
        targetType: "catalog_item",
        actorId: "admin-1",
      }),
    });
  });

  it("rejects an invalid unit", async () => {
    const state = await createCatalogItemAction(
      {},
      form({ name: "Sugar", unit: "crate", category: "Food" }),
    );
    expect(state.success).toBeUndefined();
    expect(prisma.catalogItem.create).not.toHaveBeenCalled();
  });

  it("requires catalogue permission and a recent password step-up", async () => {
    vi.mocked(hasRecentAdminStepUp).mockResolvedValue(false);
    const locked = await createCatalogItemAction(
      {},
      form({ name: "Sugar", unit: "kg", category: "Food" }),
    );
    expect(locked.success).toBeUndefined();
    expect(locked.message).toMatch(/unlock/i);
    expect(prisma.catalogItem.create).not.toHaveBeenCalled();

    vi.mocked(hasRecentAdminStepUp).mockResolvedValue(true);
    vi.mocked(getAdminActor).mockResolvedValue({
      id: "admin-2",
      email: "agent@example.test",
      name: "Agent",
      role: "SUPPORT_AGENT",
      sessionId: "session-2",
      timezone: "Africa/Dar_es_Salaam",
      mfaEnabled: true,
    } as never);
    const denied = await createCatalogItemAction(
      {},
      form({ name: "Sugar", unit: "kg", category: "Food" }),
    );
    expect(denied.success).toBeUndefined();
    expect(denied.message).toMatch(/permission/i);
    expect(recordAdminAccessDenied).toHaveBeenCalled();
    expect(prisma.catalogItem.create).not.toHaveBeenCalled();
  });
});
