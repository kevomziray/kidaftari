import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({
  prisma: { billingPayment: { findFirst: vi.fn(), update: vi.fn() } },
}));
vi.mock("@/lib/billing", () => ({ applyPaidBilling: vi.fn() }));
vi.mock("@/lib/payments/config", () => ({
  getPaymentGateway: vi.fn(),
}));

import { POST } from "@/app/api/payments/palmpesa/callback/route";
import { applyPaidBilling } from "@/lib/billing";
import { getPaymentGateway } from "@/lib/payments/config";
import { prisma } from "@/lib/prisma";

function post(body: unknown) {
  return new Request("http://localhost/api/payments/palmpesa/callback", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getPaymentGateway).mockResolvedValue({
    provider: "palmpesa",
    baseUrl: "https://palmpesa.co.tz",
    apiToken: "token",
    signingSecret: null,
    source: "database",
  });
  // First lookup finds the payment; the event-id lookup finds nothing by default.
  vi.mocked(prisma.billingPayment.findFirst)
    .mockResolvedValueOnce({ id: "pay-1", status: "PENDING", amountTzs: 8000 } as never)
    .mockResolvedValue(null);
  vi.mocked(prisma.billingPayment.update).mockResolvedValue({} as never);
});

describe("PalmPesa callback", () => {
  it("marks a COMPLETED payment paid once", async () => {
    const response = await POST(
      post({
        event: "payment.completed",
        event_id: "evt-1",
        transaction_id: "ext-1",
        order_id: "PALMPESA-1",
        status: "COMPLETED",
        amount: 8000,
        currency: "TZS",
      }),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ status: "paid" });
    expect(applyPaidBilling).toHaveBeenCalledWith("pay-1");
  });

  it("ignores a repeated event id", async () => {
    vi.mocked(prisma.billingPayment.findFirst)
      .mockResolvedValueOnce({ id: "pay-1", status: "PENDING", amountTzs: 8000 } as never)
      .mockResolvedValueOnce({ id: "pay-1" } as never);

    const response = await POST(
      post({ event_id: "evt-1", transaction_id: "ext-1", status: "COMPLETED", amount: 8000 }),
    );
    expect(await response.json()).toMatchObject({ duplicate: true });
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });

  it("ignores an amount mismatch", async () => {
    const response = await POST(
      post({ event_id: "evt-2", transaction_id: "ext-1", status: "COMPLETED", amount: 100 }),
    );
    expect(await response.json()).toMatchObject({ ignored: "amount mismatch" });
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });

  it("records a failure status without applying", async () => {
    const response = await POST(
      post({ event_id: "evt-3", transaction_id: "ext-1", status: "CANCELLED" }),
    );
    expect(await response.json()).toMatchObject({ status: "failed" });
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });

  it("rejects an unsigned callback when signing is enabled", async () => {
    vi.mocked(getPaymentGateway).mockResolvedValue({
      provider: "palmpesa",
      baseUrl: "https://palmpesa.co.tz",
      apiToken: "token",
      signingSecret: "secret",
      source: "database",
    });
    const response = await POST(
      post({ event_id: "evt-4", transaction_id: "ext-1", status: "COMPLETED" }),
    );
    expect(response.status).toBe(401);
    expect(applyPaidBilling).not.toHaveBeenCalled();
  });
});
