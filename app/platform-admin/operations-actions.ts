"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { prisma } from "@/lib/prisma";
import { applyPaidBilling } from "@/lib/billing";
import { PLANS } from "@/lib/plans";
import { encryptSecret } from "@/lib/crypto";
import { sendEmail } from "@/lib/email";
import { getSmsProvider } from "@/lib/sms";
import { reverseKredooReferral } from "@/lib/referrals/kredoo";
import {
  getAdminActor,
  hasRecentAdminStepUp,
  recordAdminAccessDenied,
  type AdminActor,
} from "@/lib/admin/auth";
import { adminRequestMeta, writeAdminAudit } from "@/lib/admin/audit";
import { hasAdminPermission, type AdminPermission } from "@/lib/admin/roles";
import type { Plan } from "@prisma/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PLAN_IDS: Plan[] = ["FREE", "STARTER", "PRO", "ENTERPRISE"];

function withQuery(base: string, key: string, value: string) {
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}${key}=${value}`;
}

async function audit(
  actor: AdminActor,
  action: string,
  input: {
    targetType?: string;
    targetId?: string;
    reason?: string;
    reference?: string;
    before?: unknown;
    after?: unknown;
  },
) {
  const meta = await adminRequestMeta();
  await writeAdminAudit({ actor, action, ...input, ...meta });
}

/** Guards a sensitive core mutation: session + MFA + permission + recent password step-up. */
async function requireOperator(permission: AdminPermission, returnPath: string) {
  const actor = await getAdminActor();
  if (!actor) redirect("/platform-admin/login");
  if (!actor.mfaEnabled) redirect("/platform-admin/mfa");
  if (!hasAdminPermission(actor.role, permission)) {
    await recordAdminAccessDenied(actor, permission);
    redirect(withQuery(returnPath, "error", "permission"));
  }
  if (!(await hasRecentAdminStepUp(actor))) {
    redirect(withQuery(returnPath, "error", "stepup"));
  }
  return actor;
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

export async function setBusinessPlanAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const businessId = String(formData.get("businessId") ?? "");
  if (!UUID.test(businessId)) redirect("/platform-admin/businesses?error=missing");
  const base = `/platform-admin/businesses/${businessId}`;
  const actor = await requireOperator("businesses:manage", base);
  const plan = String(formData.get("plan") ?? "") as Plan;
  if (!PLAN_IDS.includes(plan)) redirect(withQuery(base, "error", "plan"));

  let destination = withQuery(base, "op", "planUpdated");
  try {
    const business = await prisma.business.findUnique({
      where: { id: businessId },
      select: { id: true, plan: true },
    });
    if (!business) {
      destination = withQuery(base, "error", "missing");
    } else {
      const allowance = plan === "FREE" ? 0 : PLANS[plan].smsIncluded;
      await prisma.business.update({
        where: { id: businessId },
        data: {
          plan,
          ...(allowance
            ? { smsCredits: { increment: allowance }, creditsRenewedAt: new Date() }
            : {}),
          planRenewsAt: plan === "FREE" ? null : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          renewalReminder7At: null,
          renewalReminder1At: null,
          planDowngradedAt: null,
        },
      });
      await audit(actor, "BUSINESS_PLAN_CHANGED", {
        targetType: "business",
        targetId: businessId,
        before: { plan: business.plan },
        after: { plan, creditsGranted: allowance },
      });
      revalidatePath(base);
      revalidatePath("/platform-admin/businesses");
      revalidatePath("/platform-admin/plans");
      revalidatePath("/billing");
    }
  } catch {
    console.error("Admin plan change failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

export async function addSmsCreditsAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const businessId = String(formData.get("businessId") ?? "");
  if (!UUID.test(businessId)) redirect("/platform-admin/businesses?error=missing");
  const base = `/platform-admin/businesses/${businessId}`;
  const actor = await requireOperator("sms:manage", base);
  const credits = Number(formData.get("credits") ?? 0);
  if (!Number.isInteger(credits) || credits <= 0 || credits > 10_000) {
    redirect(withQuery(base, "error", "credits"));
  }

  let destination = withQuery(base, "op", "creditsAdded");
  try {
    await prisma.business.update({
      where: { id: businessId },
      data: { smsCredits: { increment: credits } },
    });
    await audit(actor, "SMS_CREDITS_GRANTED", {
      targetType: "business",
      targetId: businessId,
      after: { credits },
    });
    revalidatePath(base);
    revalidatePath("/platform-admin/businesses");
    revalidatePath("/platform-admin/sms");
  } catch {
    console.error("Admin SMS credit grant failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

export async function setBusinessAccessAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const businessId = String(formData.get("businessId") ?? "");
  if (!UUID.test(businessId)) redirect("/platform-admin/businesses?error=missing");
  const base = `/platform-admin/businesses/${businessId}`;
  const actor = await requireOperator("businesses:manage", base);
  const active = String(formData.get("active") ?? "") === "true";

  let destination = withQuery(base, "op", active ? "restored" : "suspended");
  try {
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
    await audit(actor, active ? "BUSINESS_ACCESS_RESTORED" : "BUSINESS_ACCESS_SUSPENDED", {
      targetType: "business",
      targetId: businessId,
      after: { active },
    });
    revalidatePath(base);
    revalidatePath("/platform-admin/businesses");
  } catch {
    console.error("Admin business access change failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

async function requireBillingOperator(returnPath: string) {
  return requireOperator("billing:manage", returnPath);
}

export async function confirmBillingPaymentAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/billing";
  const actor = await requireBillingOperator(base);
  const paymentId = String(formData.get("paymentId") ?? "");
  if (!UUID.test(paymentId)) redirect(withQuery(base, "error", "missing"));

  let destination = withQuery(base, "op", "paymentConfirmed");
  try {
    const payment = await prisma.billingPayment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, amountTzs: true, purpose: true },
    });
    if (!payment) {
      destination = withQuery(base, "error", "missing");
    } else {
      if (payment.status !== "PAID") {
        await applyPaidBilling(payment.id);
        await audit(actor, "BILLING_PAYMENT_CONFIRMED", {
          targetType: "billing_payment",
          targetId: payment.id,
          after: { status: "PAID", amountTzs: payment.amountTzs, purpose: payment.purpose },
        });
      }
      revalidatePath(base);
      revalidatePath("/billing");
    }
  } catch {
    console.error("Admin payment confirmation failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

export async function markPaymentNotReceivedAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/billing";
  const actor = await requireBillingOperator(base);
  const paymentId = String(formData.get("paymentId") ?? "");
  if (!UUID.test(paymentId)) redirect(withQuery(base, "error", "missing"));

  let destination = withQuery(base, "op", "notReceived");
  let failure = false;
  try {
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
      failure = true;
      destination = withQuery(base, "error", "cannot");
    } else {
      await prisma.billingPayment.update({
        where: { id: payment.id },
        data: {
          status: "CANCELLED",
          rawPayload: {
            cancelledBy: actor.id,
            cancelledAt: new Date().toISOString(),
            reason: "Payment not received",
          },
        },
      });
      await audit(actor, "BILLING_PAYMENT_CANCELLED", {
        targetType: "billing_payment",
        targetId: payment.id,
        before: { status: "PENDING" },
        after: { status: "CANCELLED", amountTzs: payment.amountTzs },
      });
      await tellOwnerToRepay({
        businessId: payment.businessId,
        businessName: payment.business.businessName,
        amountTzs: payment.amountTzs,
      });
      revalidatePath(base);
      revalidatePath("/billing");
    }
  } catch {
    console.error("Admin payment cancellation failed");
    destination = withQuery(base, "error", "failed");
  }
  if (!failure) revalidatePath(base);
  redirect(destination);
}

export async function deletePaymentAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/billing";
  const actor = await requireBillingOperator(base);
  const paymentId = String(formData.get("paymentId") ?? "");
  if (!UUID.test(paymentId)) redirect(withQuery(base, "error", "missing"));

  let destination = withQuery(base, "op", "paymentDeleted");
  try {
    const payment = await prisma.billingPayment.findUnique({
      where: { id: paymentId },
      select: { id: true, status: true, amountTzs: true, businessId: true },
    });
    if (!payment || payment.status === "PAID") {
      destination = withQuery(base, "error", "cannot");
    } else {
      await prisma.billingPayment.delete({ where: { id: payment.id } });
      await audit(actor, "BILLING_PAYMENT_DELETED", {
        targetType: "billing_payment",
        targetId: payment.id,
        before: {
          status: payment.status,
          amountTzs: payment.amountTzs,
          businessId: payment.businessId,
        },
      });
      revalidatePath(base);
      revalidatePath("/billing");
    }
  } catch {
    console.error("Admin payment deletion failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

export async function saveEmailSettingsAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/email";
  const actor = await requireOperator("email:manage", base);
  const rawProvider = String(formData.get("provider") ?? "console");
  const provider = rawProvider === "resend" || rawProvider === "postmark" ? rawProvider : "console";
  const fromAddress = String(formData.get("fromAddress") ?? "").trim();
  const fromName = String(formData.get("fromName") ?? "").trim();
  const apiKey = String(formData.get("apiKey") ?? "").trim();
  if (fromAddress && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) {
    redirect(withQuery(base, "error", "address"));
  }

  let destination = withQuery(base, "op", "saved");
  try {
    await prisma.emailSetting.upsert({
      where: { id: "singleton" },
      create: {
        id: "singleton",
        provider,
        fromAddress: fromAddress || null,
        fromName: fromName || null,
        apiKeyEncrypted: apiKey ? encryptSecret(apiKey) : null,
        updatedById: actor.id,
      },
      update: {
        provider,
        fromAddress: fromAddress || null,
        fromName: fromName || null,
        ...(apiKey ? { apiKeyEncrypted: encryptSecret(apiKey) } : {}),
        updatedById: actor.id,
      },
    });
    await audit(actor, "EMAIL_SETTINGS_UPDATED", {
      targetType: "email_setting",
      targetId: "singleton",
      after: { provider, keyChanged: Boolean(apiKey) },
    });
    revalidatePath(base);
  } catch {
    console.error("Admin email settings save failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

export async function sendTestEmailAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/email";
  const actor = await requireOperator("email:manage", base);
  const to = String(formData.get("to") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) redirect(withQuery(base, "error", "to"));

  let destination = withQuery(base, "op", "tested");
  try {
    await sendEmail({
      to,
      subject: "KREDOO email test",
      text: "This is a test message from KREDOO. If you received it, the email provider is configured.\n\n— KREDOO",
    });
    await audit(actor, "EMAIL_TEST_SENT", {
      targetType: "email_setting",
      targetId: "singleton",
      after: { domain: to.split("@")[1] ?? null },
    });
  } catch {
    console.error("Test email failed");
    destination = withQuery(base, "error", "send");
  }
  redirect(destination);
}

export async function retryEmailAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/email";
  const actor = await requireOperator("email:manage", base);
  const id = String(formData.get("emailId") ?? "");
  if (!UUID.test(id)) redirect(withQuery(base, "error", "retry"));

  let destination = withQuery(base, "op", "retried");
  try {
    const job = await prisma.emailReminder.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!job || job.status !== "FAILED") {
      destination = withQuery(base, "error", "retry");
    } else {
      await prisma.emailReminder.update({
        where: { id },
        data: { status: "PENDING", error: null, sentAt: null, sendAt: new Date() },
      });
      await audit(actor, "EMAIL_RETRY_QUEUED", {
        targetType: "email_reminder",
        targetId: id,
        before: { status: "FAILED" },
        after: { status: "PENDING" },
      });
      revalidatePath(base);
    }
  } catch {
    console.error("Admin email retry failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

const PAYMENT_PROVIDERS = ["manual", "palmpesa", "azampay"] as const;
type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export async function savePaymentGatewayAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/payments";
  const actor = await requireOperator("payments:manage", base);
  const provider = String(formData.get("provider") ?? "manual") as PaymentProvider;
  if (!PAYMENT_PROVIDERS.includes(provider)) redirect(withQuery(base, "error", "provider"));
  const baseUrl = String(formData.get("baseUrl") ?? "").trim();
  if (baseUrl && !/^https:\/\//i.test(baseUrl)) redirect(withQuery(base, "error", "url"));
  const apiToken = String(formData.get("apiToken") ?? "").trim();
  const signingSecret = String(formData.get("signingSecret") ?? "").trim();

  let destination = withQuery(base, "op", "saved");
  try {
    await prisma.paymentGatewaySetting.upsert({
      where: { id: "singleton" },
      create: {
        id: "singleton",
        provider,
        baseUrl: baseUrl || null,
        apiTokenEncrypted: apiToken ? encryptSecret(apiToken) : null,
        signingSecretEncrypted: signingSecret ? encryptSecret(signingSecret) : null,
        updatedById: actor.id,
      },
      update: {
        provider,
        baseUrl: baseUrl || null,
        ...(apiToken ? { apiTokenEncrypted: encryptSecret(apiToken) } : {}),
        ...(signingSecret ? { signingSecretEncrypted: encryptSecret(signingSecret) } : {}),
        updatedById: actor.id,
      },
    });
    await audit(actor, "PAYMENT_GATEWAY_UPDATED", {
      targetType: "payment_gateway_setting",
      targetId: "singleton",
      after: { provider, tokenChanged: Boolean(apiToken), signingChanged: Boolean(signingSecret) },
    });
    revalidatePath(base);
  } catch {
    console.error("Admin payment gateway save failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}

export async function reverseReferralAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const base = "/platform-admin/referrals";
  const actor = await requireOperator("referrals:manage", base);
  const referralId = String(formData.get("referralId") ?? "");
  if (!UUID.test(referralId)) redirect(withQuery(base, "error", "missing"));

  let destination = withQuery(base, "error", "not-rewarded");
  try {
    const reversed = await reverseKredooReferral(referralId, "Reversed by an administrator.");
    if (reversed) {
      await audit(actor, "REFERRAL_REVERSED", {
        targetType: "referral",
        targetId: referralId,
        after: { status: "REVERSED" },
      });
      revalidatePath(base);
      destination = withQuery(base, "op", "reversed");
    }
  } catch {
    console.error("Admin referral reversal failed");
    destination = withQuery(base, "error", "failed");
  }
  redirect(destination);
}
