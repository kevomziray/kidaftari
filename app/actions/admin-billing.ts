"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { applyPaidBilling } from "@/lib/billing";
import { PLANS } from "@/lib/plans";
import { getSmsProvider } from "@/lib/sms";
import { requireAdmin, writePlatformAudit } from "@/lib/platform-auth";
import { prisma } from "@/lib/prisma";
import type { Plan } from "@prisma/client";

const PLAN_IDS: Plan[] = ["FREE", "STARTER", "PRO"];

export async function setBusinessPlanAction(formData: FormData) {
  await assertSameOrigin();
  const session = await requireAdmin();
  const businessId = String(formData.get("businessId") ?? "");
  const plan = String(formData.get("plan") ?? "") as Plan;
  if (!PLAN_IDS.includes(plan)) redirect("/admin/businesses?error=plan");

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: { id: true, plan: true },
  });
  if (!business) redirect("/admin/businesses?error=missing");

  const allowance = plan === "FREE" ? 0 : PLANS[plan].smsIncluded;
  await prisma.business.update({
    where: { id: businessId },
    data: {
      plan,
      ...(allowance ? { smsCredits: { increment: allowance }, creditsRenewedAt: new Date() } : {}),
      planRenewsAt: plan === "FREE" ? null : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      renewalReminder7At: null,
      renewalReminder1At: null,
      planDowngradedAt: null,
    },
  });
  await writePlatformAudit({
    adminId: session.adminId,
    action: "BUSINESS_PLAN_CHANGED",
    entityType: "Business",
    entityId: businessId,
    description: "Plan changed by an administrator.",
    metadata: { from: business.plan, to: plan, creditsGranted: allowance },
  });

  revalidatePath("/admin/businesses");
  redirect("/admin/businesses?planUpdated=1");
}

export async function addSmsCreditsAction(formData: FormData) {
  await assertSameOrigin();
  const session = await requireAdmin();
  const businessId = String(formData.get("businessId") ?? "");
  const credits = Number(formData.get("credits") ?? 0);
  if (!Number.isInteger(credits) || credits <= 0 || credits > 10_000) {
    redirect("/admin/businesses?error=credits");
  }

  await prisma.business.update({
    where: { id: businessId },
    data: { smsCredits: { increment: credits } },
  });
  await writePlatformAudit({
    adminId: session.adminId,
    action: "SMS_CREDITS_GRANTED",
    entityType: "Business",
    entityId: businessId,
    description: "SMS credits granted by an administrator.",
    metadata: { credits },
  });

  revalidatePath("/admin/businesses");
  redirect("/admin/businesses?creditsAdded=1");
}

export async function confirmBillingPaymentAction(formData: FormData) {
  await assertSameOrigin();
  const session = await requireAdmin();
  const paymentId = String(formData.get("paymentId") ?? "");
  const payment = await prisma.billingPayment.findUnique({
    where: { id: paymentId },
    select: { id: true, status: true, amountTzs: true, purpose: true },
  });
  if (!payment) redirect("/admin/businesses?error=missing");

  if (payment.status !== "PAID") {
    await applyPaidBilling(payment.id);
    await writePlatformAudit({
      adminId: session.adminId,
      action: "BILLING_PAYMENT_CONFIRMED",
      entityType: "BillingPayment",
      entityId: payment.id,
      description: "Payment confirmed manually.",
      metadata: { amountTzs: payment.amountTzs, purpose: payment.purpose },
    });
  }

  revalidatePath("/admin/businesses");
  revalidatePath("/billing");
  redirect("/admin/businesses?paymentConfirmed=1");
}

/** Suspends or restores a shop. Suspension revokes every signed-in user at once. */
export async function setBusinessAccessAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const session = await requireAdmin();
  const businessId = String(formData.get("businessId") ?? "");
  const active = String(formData.get("active") ?? "") === "true";

  await prisma.$transaction(async (tx) => {
    const business = await tx.business.findUnique({
      where: { id: businessId },
      select: { id: true, businessName: true },
    });
    if (!business) throw new Error("Business not found.");

    await tx.business.update({ where: { id: businessId }, data: { active } });
    if (!active) {
      await tx.userSession.updateMany({
        where: { user: { businessId }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  });

  await writePlatformAudit({
    adminId: session.adminId,
    action: active ? "BUSINESS_ACCESS_RESTORED" : "BUSINESS_ACCESS_SUSPENDED",
    entityType: "Business",
    entityId: businessId,
    description: active
      ? "Shop access restored by an administrator."
      : "Shop access suspended; all sessions revoked.",
  });

  revalidatePath("/admin/businesses");
  redirect(`/admin/businesses?access=${active ? "restored" : "suspended"}`);
}

async function tellOwnerToRepay(input: {
  businessId: string;
  businessName: string;
  amountTzs: number;
}) {
  const owners = await prisma.user.findMany({
    where: {
      businessId: input.businessId,
      role: "OWNER",
      active: true,
      phone: { not: null },
    },
    select: { phone: true, language: true },
    take: 3,
  });
  if (!owners.length) return;

  const provider = getSmsProvider();
  for (const owner of owners) {
    if (!owner.phone) continue;
    const body =
      owner.language === "SW"
        ? `KREDOO: Malipo ya TZS ${input.amountTzs.toLocaleString("en-TZ")} kwa ${input.businessName} hayakupokelewa. Tafadhali lipa tena kwenye ukurasa wa Billing.`
        : `KREDOO: The TZS ${input.amountTzs.toLocaleString("en-TZ")} payment for ${input.businessName} was not received. Please pay again from the Billing page.`;
    await provider
      .send({
        to: owner.phone,
        body,
        senderId: process.env.SMS_SENDER_ID ?? null,
        clientReference: `payment-retry-${input.businessId}`,
      })
      .catch((error) => console.error("Repay notice failed", input.businessId, error));
  }
}

/** Marks a pending payment as not received and asks the owner to pay again. */
export async function markPaymentNotReceivedAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const session = await requireAdmin();
  const paymentId = String(formData.get("paymentId") ?? "");

  const payment = await prisma.billingPayment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      status: true,
      amountTzs: true,
      businessId: true,
      business: { select: { businessName: true } },
    },
  });
  if (!payment || payment.status !== "PENDING") {
    redirect("/admin/businesses?payment=cannot");
  }

  await prisma.billingPayment.update({
    where: { id: payment.id },
    data: {
      status: "CANCELLED",
      rawPayload: {
        cancelledBy: session.adminId,
        cancelledAt: new Date().toISOString(),
        reason: "Payment not received",
      },
    },
  });

  await writePlatformAudit({
    adminId: session.adminId,
    action: "BILLING_PAYMENT_CANCELLED",
    entityType: "BillingPayment",
    entityId: payment.id,
    description: "Pending payment marked as not received.",
    metadata: { amountTzs: payment.amountTzs, businessId: payment.businessId },
  });

  await tellOwnerToRepay({
    businessId: payment.businessId,
    businessName: payment.business.businessName,
    amountTzs: payment.amountTzs,
  });

  revalidatePath("/admin/businesses");
  revalidatePath("/billing");
  redirect("/admin/businesses?payment=not-received");
}

/** Removes a pending or failed payment record entirely. Paid records are kept. */
export async function deletePaymentAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const session = await requireAdmin();
  const paymentId = String(formData.get("paymentId") ?? "");

  const payment = await prisma.billingPayment.findUnique({
    where: { id: paymentId },
    select: { id: true, status: true, amountTzs: true, businessId: true },
  });
  if (!payment || payment.status === "PAID") {
    redirect("/admin/businesses?payment=cannot");
  }

  await prisma.billingPayment.delete({ where: { id: payment.id } });

  await writePlatformAudit({
    adminId: session.adminId,
    action: "BILLING_PAYMENT_DELETED",
    entityType: "BillingPayment",
    entityId: payment.id,
    description: "Unpaid payment record deleted.",
    metadata: {
      amountTzs: payment.amountTzs,
      status: payment.status,
      businessId: payment.businessId,
    },
  });

  revalidatePath("/admin/businesses");
  revalidatePath("/billing");
  redirect("/admin/businesses?payment=deleted");
}
