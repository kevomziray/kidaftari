"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { encryptSecret } from "@/lib/crypto";
import { sendEmail } from "@/lib/email";
import { requireAdmin, writePlatformAudit } from "@/lib/platform-auth";
import { prisma } from "@/lib/prisma";

export async function saveEmailSettingsAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const session = await requireAdmin();

  const provider =
    String(formData.get("provider") ?? "console") === "resend" ? "resend" : "console";
  const fromAddress = String(formData.get("fromAddress") ?? "").trim();
  const fromName = String(formData.get("fromName") ?? "").trim();
  const apiKey = String(formData.get("apiKey") ?? "").trim();

  if (fromAddress && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromAddress)) {
    redirect("/admin/email?error=address");
  }

  await prisma.emailSetting.upsert({
    where: { id: "singleton" },
    create: {
      id: "singleton",
      provider,
      fromAddress: fromAddress || null,
      fromName: fromName || null,
      apiKeyEncrypted: apiKey ? encryptSecret(apiKey) : null,
      updatedById: session.adminId,
    },
    update: {
      provider,
      fromAddress: fromAddress || null,
      fromName: fromName || null,
      ...(apiKey ? { apiKeyEncrypted: encryptSecret(apiKey) } : {}),
      updatedById: session.adminId,
    },
  });

  await writePlatformAudit({
    adminId: session.adminId,
    action: "EMAIL_SETTINGS_UPDATED",
    entityType: "EmailSetting",
    entityId: "singleton",
    description: "Email provider settings changed.",
    metadata: { provider, keyChanged: Boolean(apiKey) },
  });

  revalidatePath("/admin/email");
  redirect("/admin/email?saved=1");
}

export async function sendTestEmailAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  await requireAdmin();
  const to = String(formData.get("to") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) redirect("/admin/email?error=to");

  try {
    await sendEmail({
      to,
      subject: "KREDOO email test",
      text: "This is a test message from KREDOO. If you received it, the email provider is configured.\n\n— KREDOO",
    });
  } catch (error) {
    console.error("Test email failed", error);
    redirect("/admin/email?error=send");
  }
  redirect("/admin/email?tested=1");
}

/** Re-queues a failed email so the next worker run tries again. */
export async function retryEmailAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  await requireAdmin();
  const id = String(formData.get("emailId") ?? "");

  const job = await prisma.emailReminder.findUnique({
    where: { id },
    select: { id: true, status: true },
  });
  if (!job || job.status !== "FAILED") redirect("/admin/email?error=retry");

  await prisma.emailReminder.update({
    where: { id },
    data: { status: "PENDING", error: null, sentAt: null, sendAt: new Date() },
  });
  revalidatePath("/admin/email");
  redirect("/admin/email?retried=1");
}
