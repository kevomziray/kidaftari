import "server-only";

import { prisma } from "@/lib/prisma";
import { getSmsProvider } from "@/lib/sms";

/**
 * Tells the owner that a cashier asked to exceed a customer's credit limit.
 * This is platform traffic, so it is not charged to the shop's SMS wallet.
 */
export async function notifyOwnerOfApproval(input: {
  businessId: string;
  customerName: string;
  amountTzs: number;
  requestedByName: string;
}) {
  try {
    const owners = await prisma.user.findMany({
      where: {
        businessId: input.businessId,
        role: "OWNER",
        active: true,
        phone: { not: null },
      },
      select: { phone: true },
      take: 3,
    });
    if (!owners.length) return;

    const amount = input.amountTzs.toLocaleString("en-TZ");
    const body = `KREDOO: ${input.requestedByName} asked to give ${input.customerName} TZS ${amount} on credit, above the limit. Open Credit to approve.`;
    const provider = getSmsProvider();

    for (const owner of owners) {
      if (!owner.phone) continue;
      await provider.send({
        to: owner.phone,
        body,
        senderId: process.env.SMS_SENDER_ID ?? null,
        clientReference: `approval-${input.businessId}`,
      });
    }
  } catch (error) {
    // A failed notification must never lose the approval request itself.
    console.error("Owner approval notification failed", error);
  }
}
