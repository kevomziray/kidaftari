import "server-only";

import { deviceLabel } from "@/lib/device";
import { prisma } from "@/lib/prisma";
import { getSmsProvider } from "@/lib/sms";

/**
 * Warns the owner when a staff login appears on a device it has not used before.
 * This is the cheapest defence against one login being shared by several people.
 */
export async function notifyOwnerOfNewDevice(input: {
  businessId: string;
  userId: string;
  staffName: string;
  userAgent: string | null;
}) {
  try {
    const owners = await prisma.user.findMany({
      where: {
        businessId: input.businessId,
        role: "OWNER",
        active: true,
        phone: { not: null },
        id: { not: input.userId },
      },
      select: { phone: true },
      take: 3,
    });
    if (!owners.length) return;

    const body = `KREDOO: ${input.staffName} signed in from a new device (${deviceLabel(
      input.userAgent,
    )}). If this was not them, change the password.`;
    const provider = getSmsProvider();

    for (const owner of owners) {
      if (!owner.phone) continue;
      await provider.send({
        to: owner.phone,
        body,
        senderId: process.env.SMS_SENDER_ID ?? null,
        clientReference: `new-device-${input.businessId}`,
      });
    }
  } catch (error) {
    // A failed alert must never block a legitimate sign-in.
    console.error("New device notification failed", error);
  }
}
