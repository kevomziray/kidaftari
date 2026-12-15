import "server-only";

import { emailReceiptsEnabled } from "@/lib/confirmations";
import { buildReminderEmail, sendEmail } from "@/lib/email";
import { formatTzs } from "@/lib/formatters";
import { prisma } from "@/lib/prisma";
import { getSmsProvider } from "@/lib/sms";
import { getCustomerBalanceForBusiness } from "@/server/finance";

/** The owner's head-up goes this long before the email leaves. */
export const EMAIL_LEAD_MS = 30 * 60 * 1000;

export type EmailWorkerOutcome = {
  notified: number;
  sent: number;
  cancelled: number;
  failed: number;
};

function eligiblePlan(plan: string) {
  return plan === "PRO" || plan === "ENTERPRISE";
}

async function textOwners(input: {
  businessId: string;
  businessName: string;
  customerName: string;
  toEmail: string;
  balanceTzs: number;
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
        ? `KREDOO: Barua pepe ya kikumbusho kwa ${input.customerName} (${input.toEmail}) ya TZS ${input.balanceTzs.toLocaleString("en-TZ")} itatumwa baada ya dakika 30. Kama wamelipa, rekodi malipo sasa ili isitumwe.`
        : `KREDOO: A reminder email to ${input.customerName} (${input.toEmail}) for TZS ${input.balanceTzs.toLocaleString("en-TZ")} goes out in 30 minutes. If they have paid, record the payment now to stop it.`;
    await provider
      .send({
        to: owner.phone,
        body,
        senderId: process.env.SMS_SENDER_ID ?? null,
        clientReference: `email-headsup-${input.businessId}`,
      })
      .catch((error) => console.error("Email head-up SMS failed", input.businessId, error));
  }
}

/**
 * Two-step email delivery:
 *  1. 30 minutes before sendAt, the owner gets an SMS head-up.
 *  2. At sendAt the balance is re-checked; a settled account cancels the email.
 */
export async function runEmailWorker(now = new Date()): Promise<EmailWorkerOutcome> {
  const outcome: EmailWorkerOutcome = { notified: 0, sent: 0, cancelled: 0, failed: 0 };

  const jobs = await prisma.emailReminder.findMany({
    where: { status: "PENDING", sendAt: { lte: new Date(now.getTime() + EMAIL_LEAD_MS) } },
    orderBy: { sendAt: "asc" },
    take: 50,
  });

  for (const job of jobs) {
    const [business, customer] = await Promise.all([
      prisma.business.findUnique({
        where: { id: job.businessId },
        select: {
          id: true,
          businessName: true,
          businessPhone: true,
          businessEmail: true,
          plan: true,
          emailRemindersEnabled: true,
          sendEmailReceipts: true,
          active: true,
        },
      }),
      prisma.customer.findUnique({
        where: { id: job.customerId },
        select: {
          id: true,
          fullName: true,
          email: true,
          emailReminderEnabled: true,
          preferredLanguage: true,
          active: true,
        },
      }),
    ]);

    const cancel = async (reason: string) => {
      await prisma.emailReminder.update({
        where: { id: job.id },
        data: { status: "CANCELLED", error: reason.slice(0, 255) },
      });
      outcome.cancelled += 1;
    };

    // Receipts are transactional: immediate, no head-up, and not gated by the
    // customer's reminder preference.
    const isReceipt = job.kind === "CREDIT_RECEIPT" || job.kind === "PAYMENT_RECEIPT";
    if (isReceipt) {
      if (
        !business ||
        !customer ||
        !business.active ||
        !customer.active ||
        !customer.email ||
        !eligiblePlan(business.plan) ||
        !emailReceiptsEnabled(business)
      ) {
        await cancel("Receipt could not be sent.");
        continue;
      }
      try {
        const result = await sendEmail({
          to: customer.email,
          subject: job.subject,
          text: job.body,
        });
        await prisma.emailReminder.update({
          where: { id: job.id },
          data: {
            status: "SENT",
            sentAt: new Date(),
            providerId: result.providerId,
          },
        });
        outcome.sent += 1;
      } catch (error) {
        console.error("Receipt email failed", job.id, error);
        await prisma.emailReminder.update({
          where: { id: job.id },
          data: {
            status: "FAILED",
            error: (error instanceof Error ? error.message : "Unknown email error").slice(0, 255),
          },
        });
        outcome.failed += 1;
      }
      continue;
    }

    if (
      !business ||
      !customer ||
      !business.active ||
      !customer.active ||
      !business.emailRemindersEnabled ||
      !customer.emailReminderEnabled ||
      !customer.email ||
      !eligiblePlan(business.plan)
    ) {
      await cancel("Eligibility ended before sending.");
      continue;
    }

    const balance = await getCustomerBalanceForBusiness(business.id, customer.id);
    if (balance === null || balance <= 0) {
      await cancel("Balance settled before the email.");
      continue;
    }

    const isDue = job.sendAt.getTime() <= now.getTime();

    // Head-up window: text the owner once.
    if (!isDue) {
      if (!job.notifyOwnerAt) {
        await textOwners({
          businessId: business.id,
          businessName: business.businessName,
          customerName: customer.fullName,
          toEmail: customer.email,
          balanceTzs: balance,
        });
        await prisma.emailReminder.update({
          where: { id: job.id },
          data: { notifyOwnerAt: new Date() },
        });
        outcome.notified += 1;
      }
      continue;
    }

    // The window was missed (worker was down). Give the owner a full lead time.
    if (!job.notifyOwnerAt) {
      await textOwners({
        businessId: business.id,
        businessName: business.businessName,
        customerName: customer.fullName,
        toEmail: customer.email,
        balanceTzs: balance,
      });
      await prisma.emailReminder.update({
        where: { id: job.id },
        data: {
          notifyOwnerAt: new Date(),
          sendAt: new Date(now.getTime() + EMAIL_LEAD_MS),
        },
      });
      outcome.notified += 1;
      continue;
    }

    try {
      const content = buildReminderEmail({
        locale: customer.preferredLanguage,
        businessName: business.businessName,
        businessPhone: business.businessPhone,
        businessEmail: business.businessEmail,
        customerName: customer.fullName,
        balanceTzs: balance,
        dueDate: job.dueDate,
        overdue: job.kind === "OVERDUE",
      });
      const result = await sendEmail({
        to: customer.email,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      await prisma.emailReminder.update({
        where: { id: job.id },
        data: {
          status: "SENT",
          sentAt: new Date(),
          providerId: result.providerId,
          subject: content.subject,
          body: content.text,
          amountTzs: balance,
        },
      });
      outcome.sent += 1;
    } catch (error) {
      console.error("Email reminder send failed", job.id, error);
      await prisma.emailReminder.update({
        where: { id: job.id },
        data: {
          status: "FAILED",
          error: (error instanceof Error ? error.message : "Unknown email error").slice(0, 255),
        },
      });
      outcome.failed += 1;
    }
  }

  return outcome;
}

/** Format helper kept here so the owner SMS and tests share the same amount text. */
export function emailAmountText(amountTzs: number) {
  return formatTzs(amountTzs);
}
