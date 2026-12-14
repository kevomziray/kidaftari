import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

export type PalmPesaPaymentInput = {
  baseUrl: string;
  apiToken: string;
  transactionId: string;
  amountTzs: number;
  phone: string;
  name: string;
  email: string;
  callbackUrl: string;
  remarks?: string;
};

/**
 * PalmPesa v2 "request payment": returns at once with an order id, then the
 * customer approves a mobile-money prompt. Only the callback's COMPLETED status
 * means money was received.
 */
export async function initiatePalmPesaPayment(input: PalmPesaPaymentInput) {
  const base = input.baseUrl.replace(/\/+$/, "");
  const response = await fetch(`${base}/api/v2/async/payments`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${input.apiToken}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      transaction_id: input.transactionId,
      amount: input.amountTzs,
      currency: "TZS",
      phone: input.phone,
      name: input.name.slice(0, 255),
      email: input.email,
      callback_url: input.callbackUrl,
      buyer_remarks: input.remarks?.slice(0, 255),
    }),
    signal: AbortSignal.timeout(30_000),
  });

  const raw = await response.text();
  let payload: {
    message?: string;
    message_?: string;
    data?: { order_id?: string; status?: string };
    errors?: Record<string, string[]>;
  } = {};
  try {
    payload = JSON.parse(raw);
  } catch {
    // Keep the status-code error below; the body was not JSON.
  }

  if (!response.ok) {
    const detail =
      payload.message ??
      (payload.errors ? Object.values(payload.errors).flat()[0] : undefined) ??
      raw.slice(0, 120);
    throw new Error(`PalmPesa rejected the request (HTTP ${response.status}): ${detail}`);
  }

  const orderId = payload.data?.order_id;
  if (!orderId) throw new Error("PalmPesa did not return an order id.");
  return { orderId, status: payload.data?.status ?? null, raw: payload };
}

/**
 * Verifies a signed callback when a signing secret is configured. Without one,
 * PalmPesa sends no signature and we rely on matching the transaction id.
 */
export function verifyPalmPesaSignature(input: {
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  secret: string | null;
}) {
  if (!input.secret) return true;
  if (!input.timestamp || !input.signature) return false;
  const expected =
    "sha256=" +
    createHmac("sha256", input.secret).update(`${input.timestamp}.${input.rawBody}`).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(input.signature, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
