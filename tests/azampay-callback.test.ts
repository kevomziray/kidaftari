import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { billingPayment: { findFirst: vi.fn(), update: vi.fn() } },
}));
vi.mock("@/lib/billing", () => ({ applyPaidBilling: vi.fn() }));

import { POST } from "@/app/api/payments/azampay/callback/route";
import { applyPaidBilling } from "@/lib/billing";
import { prisma } from "@/lib/prisma";

const secret = "test-callback-secret-value";

function post(body: unknown, secretValue: string | null = secret) {
  const url = secretValue ? `http://localhost/api?secret=${secretValue}` : "http://localhost/api";
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env.AZAMPAY_CALLBACK_SECRET = secret;
  vi.mocked(prisma.billingPayment.findFirst).mockResolvedValue({
    id: "pay-1",
    status: "PENDING",
  } as never);
  vi.mocked(prisma.billingPayment.update).mockResolvedValue({} as never);
});

afterEach(() => {
  delete process.env.AZAMPAY_CALLBACK_SECRET;
});

describe("AzamPay callback", () => {
  it("is disabled without a configured secret", async () => {
    delete process.env.AZAMPAY_CALLBACK_SECRET;
    const response = await POST(post({ externalId: "x" }));
    expect(response.status).toBe(503);
  });

  it("rejects a wrong or missing secret", async () => {
    expect((await POST(post({ externalId: "x" }, "wrong"))).status).toBe(401);
    expect((await POST(post({ externalId: "x" }, null))).status).toBe(401);
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });

  it("ignores unknown references", async () => {
    vi.mocked(prisma.billingPayment.findFirst).mockResolvedValue(null);
    const response = await POST(post({ externalId: "unknown", transactionstatus: "success" }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ignored: "unknown payment" });
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });

  it("applies a successful payment once", async () => {
    const response = await POST(
      post({ externalId: "ext-1", transactionstatus: "success", reference: "REF-9" }),
    );
    expect(response.status).toBe(200);
    expect(applyPaidBilling).toHaveBeenCalledWith("pay-1");

    vi.mocked(prisma.billingPayment.findFirst).mockResolvedValue({
      id: "pay-1",
      status: "PAID",
    } as never);
    const again = await POST(post({ externalId: "ext-1", transactionstatus: "success" }));
    expect(await again.json()).toMatchObject({ alreadyPaid: true });
  });

  it("marks a failed payment FAILED and applies nothing", async () => {
    const response = await POST(post({ externalId: "ext-2", transactionstatus: "failed" }));
    expect(await response.json()).toMatchObject({ status: "failed" });
    expect(prisma.billingPayment.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }),
    );
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });
});
