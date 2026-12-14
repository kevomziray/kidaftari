"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertSameOrigin } from "@/lib/csrf";
import { requireAdmin, writePlatformAudit } from "@/lib/platform-auth";
import { reverseKredooReferral } from "@/lib/referrals/kredoo";

export async function reverseReferralAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const session = await requireAdmin();
  const referralId = String(formData.get("referralId") ?? "");

  const reversed = await reverseKredooReferral(referralId, "Reversed by an administrator.");
  if (reversed) {
    await writePlatformAudit({
      adminId: session.adminId,
      action: "REFERRAL_REVERSED",
      entityType: "Referral",
      entityId: referralId,
      description: "Referral reward reversed by an administrator.",
    });
  }

  revalidatePath("/admin/referrals");
  redirect(reversed ? "/admin/referrals?reversed=1" : "/admin/referrals?error=not-rewarded");
}
