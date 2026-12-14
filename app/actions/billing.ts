"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { assertSameOrigin } from "@/lib/csrf";
import { assertPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { requireActor } from "@/lib/tenant";
import { PLANS, TOPUPS } from "@/lib/billing";
import { getPaymentGateway, primaryOrigin } from "@/lib/payments/config";
import { initiatePalmPesaPayment } from "@/lib/payments/palmpesa";
import { azamPayConfigured } from "@/lib/payments/azampay";
import { initiateAzamPayCheckout } from "@/lib/payments/azampay";
import { track } from "@/lib/analytics";
import type { Plan } from "@prisma/client";

async function startPayment(input: {
  businessId: string;
  purpose: "SUBSCRIPTION" | "SMS_TOPUP";
  cycle: "MONTHLY" | "ANNUAL";
  plan?: Plan;
  credits?: number;
  amountTzs: number;
  phone: string | null;
  description: string;
  businessName: string;
  businessEmail: string | null;
}) {
  const externalId = randomUUID();
  const gateway = await getPaymentGateway();
  const canCollect =
    Boolean(input.phone) &&
    (gateway.provider === "palmpesa"
      ? Boolean(gateway.apiToken)
      : gateway.provider === "azampay"
        ? azamPayConfigured()
        : false);
  const payment = await prisma.billingPayment.create({
    data: {
      businessId: input.businessId,
      purpose: input.purpose,
      cycle: input.cycle,
      plan: input.plan ?? null,
      credits: input.credits ?? null,
      amountTzs: input.amountTzs,
      payerPhone: input.phone,
      externalId,
      provider: canCollect ? gateway.provider : "manual",
    },
  });

  await track("payment_started", {
    businessId: input.businessId,
    metadata: { purpose: input.purpose, amountTzs: input.amountTzs, manual: !canCollect },
  });

  if (!canCollect || !input.phone) {
    return { payment, checkout: null, manual: true };
  }

  try {
    const checkout =
      gateway.provider === "palmpesa"
        ? await initiatePalmPesaPayment({
            baseUrl: gateway.baseUrl,
            apiToken: gateway.apiToken ?? "",
            transactionId: externalId,
            amountTzs: input.amountTzs,
            phone: input.phone,
            name: input.businessName,
            email: input.businessEmail ?? "billing@kredoo.avast.co.tz",
            callbackUrl: `${primaryOrigin()}/api/payments/palmpesa/callback`,
            remarks: input.description,
          })
        : await initiateAzamPayCheckout({
            amountTzs: input.amountTzs,
            externalId,
            phone: input.phone,
            description: input.description,
          });
    const reference = "orderId" in checkout ? checkout.orderId : checkout.reference;
    if (reference) {
      await prisma.billingPayment.update({
        where: { id: payment.id },
        data: { providerReference: reference },
      });
    }
    return { payment, checkout, manual: false };
  } catch (error) {
    console.error("AzamPay checkout failed", error);
    await prisma.billingPayment.update({
      where: { id: payment.id },
      data: { status: "FAILED", rawPayload: { error: String(error).slice(0, 300) } },
    });
    return { payment, checkout: null, manual: false, failed: true };
  }
}

export async function startSubscriptionAction(formData: FormData) {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_billing");
  const plan = String(formData.get("plan") ?? "") as Plan;
  if (!(plan in PLANS) || plan === "FREE") redirect("/billing?error=plan");
  const cycle = formData.get("cycle") === "ANNUAL" ? "ANNUAL" : "MONTHLY";
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const gateway = await getPaymentGateway();
  if (gateway.provider !== "manual" && gateway.apiToken && !phone) {
    redirect("/billing?error=phone");
  }

  const result = await startPayment({
    businessId: actor.business.id,
    purpose: "SUBSCRIPTION",
    cycle,
    plan,
    amountTzs: cycle === "ANNUAL" ? PLANS[plan].priceAnnualTzs : PLANS[plan].priceTzs,
    phone,
    businessName: actor.business.businessName,
    businessEmail: actor.business.businessEmail,
    description: `Kredoo ${PLANS[plan].name} subscription`,
  });

  revalidatePath("/billing");
  if (result.failed) redirect("/billing?error=provider");
  redirect(result.manual ? "/billing?manual=1" : "/billing?started=1");
}

export async function startTopupAction(formData: FormData) {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_billing");
  const credits = Number(formData.get("credits") ?? 0);
  const pack = TOPUPS.find((entry) => entry.credits === credits);
  if (!pack) redirect("/billing?error=topup");
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const gateway = await getPaymentGateway();
  if (gateway.provider !== "manual" && gateway.apiToken && !phone) {
    redirect("/billing?error=phone");
  }

  const result = await startPayment({
    businessId: actor.business.id,
    purpose: "SMS_TOPUP",
    cycle: "MONTHLY",
    credits: pack.credits,
    amountTzs: pack.amountTzs,
    phone,
    businessName: actor.business.businessName,
    businessEmail: actor.business.businessEmail,
    description: `Kredoo ${pack.credits} SMS credits`,
  });

  revalidatePath("/billing");
  if (result.failed) redirect("/billing?error=provider");
  redirect(result.manual ? "/billing?manual=1" : "/billing?started=1");
}
