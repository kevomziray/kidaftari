"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { encryptSecret } from "@/lib/crypto";
import { requireAdmin, writePlatformAudit } from "@/lib/platform-auth";
import { prisma } from "@/lib/prisma";

const PROVIDERS = ["manual", "palmpesa", "azampay"] as const;
type Provider = (typeof PROVIDERS)[number];

export async function savePaymentGatewayAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const session = await requireAdmin();

  const provider = String(formData.get("provider") ?? "manual") as Provider;
  if (!PROVIDERS.includes(provider)) redirect("/admin/payments?error=provider");

  const baseUrl = String(formData.get("baseUrl") ?? "").trim();
  if (baseUrl && !/^https:\/\//i.test(baseUrl)) redirect("/admin/payments?error=url");

  const apiToken = String(formData.get("apiToken") ?? "").trim();
  const signingSecret = String(formData.get("signingSecret") ?? "").trim();

  await prisma.paymentGatewaySetting.upsert({
    where: { id: "singleton" },
    create: {
      id: "singleton",
      provider,
      baseUrl: baseUrl || null,
      apiTokenEncrypted: apiToken ? encryptSecret(apiToken) : null,
      signingSecretEncrypted: signingSecret ? encryptSecret(signingSecret) : null,
      updatedById: session.adminId,
    },
    update: {
      provider,
      baseUrl: baseUrl || null,
      ...(apiToken ? { apiTokenEncrypted: encryptSecret(apiToken) } : {}),
      ...(signingSecret ? { signingSecretEncrypted: encryptSecret(signingSecret) } : {}),
      updatedById: session.adminId,
    },
  });

  await writePlatformAudit({
    adminId: session.adminId,
    action: "PAYMENT_GATEWAY_UPDATED",
    entityType: "PaymentGatewaySetting",
    entityId: "singleton",
    description: "Payment gateway configuration changed.",
    metadata: { provider, tokenChanged: Boolean(apiToken), signingChanged: Boolean(signingSecret) },
  });

  revalidatePath("/admin/payments");
  redirect("/admin/payments?saved=1");
}
