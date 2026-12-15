import "server-only";

import type { Locale, Prisma } from "@prisma/client";
import { buildReceiptEmail } from "@/lib/email";

export type ReceiptBusiness = {
  id: string;
  businessName: string;
  businessPhone: string | null;
  businessEmail: string | null;
  plan: string;
  sendCreditConfirmations?: boolean | null;
  sendEmailReceipts?: boolean | null;
};

export type ReceiptCustomer = {
  id: string;
  fullName: string;
  email?: string | null;
  preferredLanguage: Locale;
};

/** SMS credit receipts default on for paid plans, off on Free. */
export function creditReceiptsEnabled(business: {
  plan: string;
  sendCreditConfirmations?: boolean | null;
}) {
  return business.sendCreditConfirmations ?? business.plan !== "FREE";
}

/** Email receipts default on for Pro and Enterprise. */
export function emailReceiptsEnabled(business: {
  plan: string;
  sendEmailReceipts?: boolean | null;
}) {
  return business.sendEmailReceipts ?? (business.plan === "PRO" || business.plan === "ENTERPRISE");
}

/**
 * Queues a receipt email. Receipts are transactional: they go out immediately,
 * with no owner head-up and regardless of the reminder preference.
 */
export async function queueEmailReceipt(
  tx: Prisma.TransactionClient,
  input: {
    business: ReceiptBusiness;
    customer: ReceiptCustomer;
    kind: "CREDIT_RECEIPT" | "PAYMENT_RECEIPT";
    amountTzs: number;
    balanceTzs: number;
    reference: string;
    recordId: string;
    occurredAt?: Date | null;
  },
) {
  if (!emailReceiptsEnabled(input.business)) return null;
  if (!input.customer.email) return null;

  const existing = await tx.emailReminder.findFirst({
    where: { creditId: input.recordId, kind: input.kind },
    select: { id: true },
  });
  if (existing) return null;

  const content = buildReceiptEmail({
    kind: input.kind,
    locale: input.customer.preferredLanguage,
    businessName: input.business.businessName,
    businessPhone: input.business.businessPhone,
    businessEmail: input.business.businessEmail,
    customerName: input.customer.fullName,
    amountTzs: input.amountTzs,
    balanceTzs: input.balanceTzs,
    reference: input.reference,
    occurredAt: input.occurredAt ?? new Date(),
  });

  return tx.emailReminder.create({
    data: {
      businessId: input.business.id,
      customerId: input.customer.id,
      creditId: input.recordId,
      kind: input.kind,
      toEmail: input.customer.email,
      subject: content.subject,
      body: content.text,
      amountTzs: input.amountTzs,
      dueDate: null,
      sendAt: new Date(),
      notifyOwnerAt: new Date(),
      status: "PENDING",
    },
  });
}
