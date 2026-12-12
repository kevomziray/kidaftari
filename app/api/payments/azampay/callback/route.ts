import { NextResponse } from "next/server";
import { applyPaidBilling } from "@/lib/billing";
import { prisma } from "@/lib/prisma";
import { safeEqual } from "@/lib/security";
import { readCallback } from "@/lib/payments/azampay";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * AzamPay collection callback.
 *
 * AzamPay does not sign callbacks with a documented header, so a shared secret
 * is configured here and passed as `?secret=` (or `x-callback-secret`). Treat the
 * field mapping as provisional until the merchant guide is confirmed.
 */
export async function POST(request: Request) {
  const expected = process.env.AZAMPAY_CALLBACK_SECRET;
  if (!expected) {
    return NextResponse.json({ error: "Callback secret is not configured." }, { status: 503 });
  }

  const url = new URL(request.url);
  const provided = url.searchParams.get("secret") ?? request.headers.get("x-callback-secret") ?? "";
  if (!provided || !safeEqual(provided, expected)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { externalId, providerReference, succeeded, statusText } = readCallback(body);
  if (!externalId) {
    return NextResponse.json({ ok: true, ignored: "no reference" });
  }

  const payment = await prisma.billingPayment.findFirst({
    where: { externalId },
    select: { id: true, status: true },
  });
  if (!payment) {
    return NextResponse.json({ ok: true, ignored: "unknown payment" });
  }
  if (payment.status === "PAID") {
    return NextResponse.json({ ok: true, alreadyPaid: true });
  }

  if (!succeeded) {
    await prisma.billingPayment.update({
      where: { id: payment.id },
      data: {
        status: "FAILED",
        rawPayload: body as object,
        ...(providerReference ? { providerReference } : {}),
      },
    });
    return NextResponse.json({ ok: true, status: "failed", detail: statusText.slice(0, 80) });
  }

  await applyPaidBilling(payment.id);
  if (providerReference) {
    await prisma.billingPayment.update({
      where: { id: payment.id },
      data: { providerReference, rawPayload: body as object },
    });
  }

  return NextResponse.json({ ok: true, status: "paid" });
}
