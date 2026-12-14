import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";

vi.mock("server-only", () => ({}));

import { initiatePalmPesaPayment, verifyPalmPesaSignature } from "@/lib/payments/palmpesa";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("PalmPesa request payment", () => {
  it("posts the documented body and returns the order id", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(202, {
        success: true,
        data: { order_id: "PALMPESA-1", status: "INITIATING" },
      }),
    );

    const result = await initiatePalmPesaPayment({
      baseUrl: "https://palmpesa.co.tz/",
      apiToken: "token-123",
      transactionId: "ext-1",
      amountTzs: 8000,
      phone: "+255745114431",
      name: "Kelvin Shop",
      email: "owner@example.test",
      callbackUrl: "https://kredoo.avast.co.tz/api/payments/palmpesa/callback",
    });

    expect(result.orderId).toBe("PALMPESA-1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://palmpesa.co.tz/api/v2/async/payments");
    expect(init.headers.authorization).toBe("Bearer token-123");
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      transaction_id: "ext-1",
      amount: 8000,
      currency: "TZS",
      phone: "+255745114431",
      callback_url: "https://kredoo.avast.co.tz/api/payments/palmpesa/callback",
    });
  });

  it("surfaces a rejection with its message", async () => {
    fetchMock.mockResolvedValue(jsonResponse(403, { error: "Invalid Token" }));
    await expect(
      initiatePalmPesaPayment({
        baseUrl: "https://palmpesa.co.tz",
        apiToken: "bad",
        transactionId: "ext-2",
        amountTzs: 1000,
        phone: "+255745114431",
        name: "Shop",
        email: "a@b.test",
        callbackUrl: "https://kredoo.avast.co.tz/cb",
      }),
    ).rejects.toThrow(/HTTP 403/);
  });
});

describe("PalmPesa callback signature", () => {
  it("accepts a valid signature", () => {
    const rawBody = '{"status":"COMPLETED"}';
    const timestamp = "1765000000";
    const secret = "signing-secret";
    const signature =
      "sha256=" + createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");

    expect(verifyPalmPesaSignature({ rawBody, timestamp, signature, secret })).toBe(true);
  });

  it("rejects a tampered body", () => {
    const secret = "signing-secret";
    const timestamp = "1765000000";
    const signature =
      "sha256=" +
      createHmac("sha256", secret).update(`${timestamp}.{"status":"PENDING"}`).digest("hex");

    expect(
      verifyPalmPesaSignature({
        rawBody: '{"status":"COMPLETED"}',
        timestamp,
        signature,
        secret,
      }),
    ).toBe(false);
  });

  it("allows unsigned callbacks when no secret is configured", () => {
    expect(
      verifyPalmPesaSignature({
        rawBody: "{}",
        timestamp: null,
        signature: null,
        secret: null,
      }),
    ).toBe(true);
  });
});
