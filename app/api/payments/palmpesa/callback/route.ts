import { NextResponse } from "next/server";
import { applyPaidBilling } from "@/lib/billing";
import { getPaymentGateway } from "@/lib/payments/config";
import { verifyPalmPesaSignature } from "@/lib/payments/palmpesa";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FINAL_FAILURES = new Set(["CANCELLED", "REJECTED", "INITIATION_FAILED", "EXPIRED"]);

type CallbackBody = {
  event?: string;
  event_id?: string;
  transaction_id?: string;
  order_id?: string;
  status?: string;
  amount?: number;
  currency?: string;
};

/**
 * PalmPesa callback. Answers 200 quickly, processes once per event_id, and only
 * treats COMPLETED as paid — a late COMPLETED after EXPIRED still counts.
 */
export async function POST(request: Request) {
  const rawBody = await request.text();
  const gateway = await getPaymentGateway();

  const signed = verifyPalmPesaSignature({
    rawBody,
    timestamp: request.headers.get("x-palmpesa-timestamp"),
    signature: request.headers.get("x-palmpesa-signature"),
    secret: gateway.signingSecret,
  });
  if (!signed) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }

  let body: CallbackBody;
  try {
    body = JSON.parse(rawBody) as CallbackBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const transactionId = body.transaction_id?.trim();
  const eventId = body.event_id?.trim();
  if (!transactionId) return NextResponse.json({ received: true, ignored: "no transaction" });

  const payment = await prisma.billingPayment.findFirst({
    where: { externalId: transactionId },
    select: { id: true, status: true, amountTzs: true },
  });
  if (!payment) return NextResponse.json({ received: true, ignored: "unknown payment" });

  if (payment.status === "PAID") {
    return NextResponse.json({ received: true, alreadyPaid: true });
  }

  if (eventId) {
    const duplicate = await prisma.billingPayment.findFirst({
      where: { providerEventId: eventId },
      select: { id: true },
    });
    if (duplicate) return NextResponse.json({ received: true, duplicate: true });
  }

  const amountMatches = typeof body.amount === "number" ? body.amount === payment.amountTzs : true;
  if (!amountMatches) {
    return NextResponse.json({ received: true, ignored: "amount mismatch" });
  }

  if (body.status === "COMPLETED") {
    await applyPaidBilling(payment.id);
    await prisma.billingPayment.update({
      where: { id: payment.id },
      data: {
        providerReference: body.order_id ?? null,
        providerEventId: eventId ?? null,
        rawPayload: body as object,
      },
    });
    return NextResponse.json({ received: true, status: "paid" });
  }

  if (body.status && FINAL_FAILURES.has(body.status)) {
    await prisma.billingPayment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        providerReference: body.order_id ?? null,
        providerEventId: eventId ?? null,
        rawPayload: body as object,
      },
    });
    return NextResponse.json({ received: true, status: "failed" });
  }

  return NextResponse.json({ received: true, status: "pending" });
}
