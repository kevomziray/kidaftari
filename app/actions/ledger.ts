"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { writeAuditLog } from "@/lib/audit";
import { notifyOwnerOfApproval } from "@/lib/approvals";
import { MAX_TZS_AMOUNT } from "@/lib/constants";
import { assertSameOrigin } from "@/lib/csrf";
import { addDays, dateFromInput, todayInTanzania } from "@/lib/dates";
import { assertPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { checkRateLimit } from "@/lib/rate-limit";
import { scheduleCreditReminders } from "@/lib/reminders";
import { creditReceiptsEnabled, queueEmailReceipt } from "@/lib/confirmations";
import { queueCreditConfirmation, queuePaymentConfirmation, reminderText } from "@/lib/sms";
import { requireActor } from "@/lib/tenant";
import {
  getCustomerBalanceForBusiness,
  type CustomerTransactionHistoryItem,
} from "@/server/finance";
import {
  creditLinesSchema,
  creditSchema,
  invalidState,
  manualReminderSchema,
  paymentSchema,
  reversalSchema,
  type ActionState,
} from "@/lib/validation";

function submissionId(value: FormDataEntryValue | null) {
  const text = String(value ?? "");
  return /^[A-Za-z0-9_-]{12,191}$/.test(text) ? text : randomUUID();
}

function documentNumber(prefix: "CR" | "PM") {
  return `${prefix}-${randomUUID().replaceAll("-", "").toUpperCase()}`;
}

function actionError(error: unknown): ActionState {
  console.error("Financial action failed", error);
  return {
    message:
      error instanceof Error ? error.message : "We could not save this record. Please try again.",
  };
}

type ParsedCreditLine = {
  productId: string | null;
  name: string;
  quantity: number;
  unitPriceTzs: number;
};

function parseCreditLines(raw: string | undefined) {
  if (!raw) return { ok: true as const, lines: [] as ParsedCreditLine[] };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return {
      ok: false as const,
      state: { message: "We could not read the item list. Refresh the page and try again." },
    };
  }
  const parsed = creditLinesSchema.safeParse(json);
  if (!parsed.success) return { ok: false as const, state: invalidState(parsed.error) };
  return { ok: true as const, lines: parsed.data as ParsedCreditLine[] };
}

function itemSummary(lines: ParsedCreditLine[]) {
  return lines
    .map((line) => `${line.quantity} × ${line.name}`)
    .join(", ")
    .slice(0, 1000);
}

export async function recordCreditAction(_: ActionState, formData: FormData): Promise<ActionState> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "record_credit");
  const parsed = creditSchema.safeParse({
    customerId: formData.get("customerId"),
    amountTzs: formData.get("amountTzs") ?? "",
    dueDate: formData.get("dueDate") ?? "",
    description: formData.get("description") ?? "",
    items: formData.get("items") ?? undefined,
  });
  if (!parsed.success) return invalidState(parsed.error);

  const itemised = parseCreditLines(parsed.data.items);
  if (!itemised.ok) return itemised.state;
  const lines = itemised.lines;
  const totalTzs = lines.length
    ? lines.reduce((sum, line) => sum + line.unitPriceTzs * line.quantity, 0)
    : (parsed.data.amountTzs ?? 0);
  if (totalTzs <= 0) return { message: "Add at least one item, or enter an amount." };
  if (totalTzs > MAX_TZS_AMOUNT) return { message: "This credit is too large to record." };
  const productIds = [
    ...new Set(lines.flatMap((line) => (line.productId ? [line.productId] : []))),
  ];

  const dueDate = parsed.data.dueDate
    ? dateFromInput(parsed.data.dueDate)
    : addDays(todayInTanzania(), actor.business.defaultCreditDueDays);
  const idempotencyKey = submissionId(formData.get("submissionId"));

  type CreditOutcome =
    | { kind: "created"; transaction: { customerId: string }; created: boolean }
    | { kind: "pending"; customerId: string };
  let result: CreditOutcome;
  let pendingCustomerName = "";
  try {
    result = await prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: { id: parsed.data.customerId, businessId: actor.business.id, active: true },
      });
      if (!customer) throw new Error("Customer was not found or is archived.");

      const existing = await tx.creditTransaction.findFirst({
        where: { businessId: actor.business.id, idempotencyKey },
      });
      if (existing) return { kind: "created" as const, transaction: existing, created: false };

      if (productIds.length) {
        const owned = await tx.product.count({
          where: { businessId: actor.business.id, id: { in: productIds } },
        });
        if (owned !== productIds.length) {
          throw new Error("One of the items is no longer available. Refresh and try again.");
        }
      }

      if (customer.creditLimit !== null) {
        const currentBalance = await getCustomerBalanceForBusiness(
          actor.business.id,
          customer.id,
          tx,
        );
        if (currentBalance === null) throw new Error("Customer was not found.");
        if (currentBalance + totalTzs > customer.creditLimit) {
          // A cashier cannot override the owner's limit: the request is queued for
          // the owner instead, so the sale is not simply lost.
          if (actor.membership.role !== "OWNER") {
            await tx.creditApproval.upsert({
              where: { idempotencyKey },
              create: {
                businessId: actor.business.id,
                customerId: customer.id,
                requestedById: actor.user.id,
                amountTzs: totalTzs,
                dueDate,
                description: parsed.data.description || (lines.length ? itemSummary(lines) : null),
                items: lines.length ? (lines as unknown as Prisma.InputJsonValue) : undefined,
                idempotencyKey,
              },
              update: {},
            });
            pendingCustomerName = customer.fullName;
            return { kind: "pending" as const, customerId: customer.id };
          }
        }
      }

      const transaction = await tx.creditTransaction.create({
        data: {
          businessId: actor.business.id,
          customerId: customer.id,
          transactionNumber: documentNumber("CR"),
          amount: totalTzs,
          dueDate,
          description: parsed.data.description || (lines.length ? itemSummary(lines) : null),
          createdById: actor.user.id,
          idempotencyKey,
        },
      });
      if (lines.length) {
        await tx.creditLineItem.createMany({
          data: lines.map((line, index) => ({
            businessId: actor.business.id,
            creditId: transaction.id,
            productId: line.productId,
            nameSnapshot: line.name,
            unitPriceTzs: line.unitPriceTzs,
            quantity: line.quantity,
            lineTotalTzs: line.unitPriceTzs * line.quantity,
            position: index,
          })),
        });
      }
      await scheduleCreditReminders(tx, {
        business: actor.business,
        customer,
        creditTransactionId: transaction.id,
        dueDate,
        createdById: actor.user.id,
      });
      {
        const balanceAfter = await getCustomerBalanceForBusiness(
          actor.business.id,
          customer.id,
          tx,
        );
        if (creditReceiptsEnabled(actor.business)) {
          await queueCreditConfirmation(tx, {
            businessId: actor.business.id,
            customerId: customer.id,
            creditId: transaction.id,
            phoneNumber: customer.phone ?? customer.normalizedPhone,
            senderId: actor.business.smsSenderId ?? process.env.SMS_SENDER_ID ?? null,
            locale: customer.preferredLanguage,
            businessName: actor.business.businessName,
            customerName: customer.fullName,
            amountTzs: transaction.amount,
            balanceTzs: balanceAfter ?? 0,
            reference: transaction.transactionNumber,
            createdById: actor.user.id,
          });
        }
        await queueEmailReceipt(tx, {
          business: actor.business,
          customer,
          kind: "CREDIT_RECEIPT",
          amountTzs: transaction.amount,
          balanceTzs: balanceAfter ?? 0,
          reference: transaction.transactionNumber,
          recordId: transaction.id,
        });
      }
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: "CREDIT_RECORDED",
          entityType: "CreditTransaction",
          entityId: transaction.id,
          description: "Credit transaction recorded.",
          afterData: {
            customerId: customer.id,
            transactionNumber: transaction.transactionNumber,
            amount: transaction.amount,
            dueDate: dueDate.toISOString(),
            itemCount: lines.length,
          },
        },
        tx,
      );
      return { kind: "created" as const, transaction, created: true };
    });
  } catch (error) {
    return actionError(error);
  }
  if (result.kind === "pending") {
    void notifyOwnerOfApproval({
      businessId: actor.business.id,
      customerName: pendingCustomerName,
      amountTzs: totalTzs,
      requestedByName: actor.user.name,
    });
    revalidatePath("/credit");
    return {
      message: "This credit is above the customer's limit. It was sent to the owner to approve.",
    };
  }
  revalidatePath("/dashboard");
  revalidatePath("/customers");
  revalidatePath(`/customers/${result.transaction.customerId}`);
  redirect(
    `/customers/${result.transaction.customerId}?credit=${result.created ? "recorded" : "already-recorded"}`,
  );
}

export async function recordPaymentAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "record_payment");
  const parsed = paymentSchema.safeParse({
    customerId: formData.get("customerId"),
    amountTzs: formData.get("amountTzs"),
    occurredAt: formData.get("occurredAt"),
    paymentMethod: formData.get("paymentMethod"),
    paymentReference: formData.get("paymentReference"),
    description: formData.get("description"),
  });
  if (!parsed.success) return invalidState(parsed.error);
  const idempotencyKey = submissionId(formData.get("submissionId"));

  let result: { payment: { customerId: string }; created: boolean };
  try {
    result = await prisma.$transaction(
      async (tx) => {
        const customer = await tx.customer.findFirst({
          where: { id: parsed.data.customerId, businessId: actor.business.id, active: true },
        });
        if (!customer) throw new Error("Customer was not found or is archived.");

        const existing = await tx.payment.findFirst({
          where: { businessId: actor.business.id, idempotencyKey },
        });
        if (existing) return { payment: existing, created: false };

        const balanceTzs = await getCustomerBalanceForBusiness(actor.business.id, customer.id, tx);
        if (balanceTzs === null) throw new Error("Customer was not found.");
        if (balanceTzs <= 0 && !actor.business.allowCustomerOverpayments) {
          throw new Error("This customer has no outstanding balance to pay.");
        }
        if (parsed.data.amountTzs > balanceTzs && !actor.business.allowCustomerOverpayments) {
          throw new Error(
            `Payment cannot be more than the outstanding balance of TZS ${balanceTzs.toLocaleString("en-TZ")}.`,
          );
        }

        const payment = await tx.payment.create({
          data: {
            businessId: actor.business.id,
            customerId: customer.id,
            paymentNumber: documentNumber("PM"),
            amount: parsed.data.amountTzs,
            paymentDate: dateFromInput(parsed.data.occurredAt),
            paymentMethod: parsed.data.paymentMethod,
            reference: parsed.data.paymentReference || null,
            notes: parsed.data.description || null,
            createdById: actor.user.id,
            idempotencyKey,
          },
        });
        const remainingTzs = balanceTzs - parsed.data.amountTzs;
        if (remainingTzs <= 0) {
          // Settled: a reminder for a paid customer must not reach them later.
          await tx.reminder.updateMany({
            where: {
              businessId: actor.business.id,
              customerId: customer.id,
              status: "PENDING",
            },
            data: { status: "CANCELLED", failureReason: "Customer balance is settled." },
          });
        }
        if (actor.business.sendPaymentConfirmations) {
          await queuePaymentConfirmation(tx, {
            businessId: actor.business.id,
            customerId: customer.id,
            paymentId: payment.id,
            phoneNumber: customer.phone ?? customer.normalizedPhone,
            senderId: actor.business.smsSenderId ?? process.env.SMS_SENDER_ID ?? null,
            locale: customer.preferredLanguage,
            businessName: actor.business.businessName,
            amountTzs: payment.amount,
            balanceTzs: remainingTzs,
            createdById: actor.user.id,
          });
        }
        await queueEmailReceipt(tx, {
          business: actor.business,
          customer,
          kind: "PAYMENT_RECEIPT",
          amountTzs: payment.amount,
          balanceTzs: remainingTzs,
          reference: payment.paymentNumber,
          recordId: payment.id,
          occurredAt: payment.paymentDate,
        });
        await writeAuditLog(
          {
            businessId: actor.business.id,
            actorId: actor.user.id,
            action: "PAYMENT_RECORDED",
            entityType: "Payment",
            entityId: payment.id,
            description: "Payment recorded.",
            afterData: {
              customerId: customer.id,
              paymentNumber: payment.paymentNumber,
              amount: payment.amount,
              remainingTzs,
            },
          },
          tx,
        );
        return { payment, created: true };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/dashboard");
  revalidatePath("/customers");
  revalidatePath(`/customers/${result.payment.customerId}`);
  redirect(
    `/customers/${result.payment.customerId}?payment=${result.created ? "recorded" : "already-recorded"}`,
  );
}

export async function reverseTransactionAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(
    actor.membership.role,
    "reverse_transactions",
    actor.user.canReverseTransactions,
  );
  const parsed = reversalSchema.safeParse({
    transactionId: formData.get("transactionId"),
    reason: formData.get("reason"),
  });
  if (!parsed.success) return invalidState(parsed.error);

  let result: { customerId: string };
  try {
    result = await prisma.$transaction(
      async (tx) => {
        const credit = await tx.creditTransaction.findFirst({
          where: {
            id: parsed.data.transactionId,
            businessId: actor.business.id,
            status: "ACTIVE",
          },
        });
        const payment = credit
          ? null
          : await tx.payment.findFirst({
              where: {
                id: parsed.data.transactionId,
                businessId: actor.business.id,
                status: "ACTIVE",
              },
            });
        if (!credit && !payment) {
          throw new Error("Transaction was not found or has already been reversed.");
        }

        const original = credit ?? payment!;
        const balanceTzs = await getCustomerBalanceForBusiness(
          actor.business.id,
          original.customerId,
          tx,
        );
        if (balanceTzs === null) throw new Error("Customer was not found.");
        const resultingBalance = credit ? balanceTzs - credit.amount : balanceTzs + payment!.amount;
        if (resultingBalance < 0 && !actor.business.allowCustomerOverpayments) {
          throw new Error(
            "Reverse the related payment first. This reversal would create a negative customer balance.",
          );
        }
        if (resultingBalance <= 0) {
          await tx.reminder.updateMany({
            where: {
              businessId: actor.business.id,
              customerId: original.customerId,
              status: "PENDING",
            },
            data: { status: "CANCELLED", failureReason: "Customer balance is settled." },
          });
        }

        const reversalData = {
          status: "REVERSED" as const,
          reversedAt: new Date(),
          reversedById: actor.user.id,
          reversalReason: parsed.data.reason,
        };
        if (credit) {
          await tx.creditTransaction.update({ where: { id: credit.id }, data: reversalData });
        } else {
          await tx.payment.update({ where: { id: payment!.id }, data: reversalData });
        }
        await writeAuditLog(
          {
            businessId: actor.business.id,
            actorId: actor.user.id,
            action: "FINANCIAL_TRANSACTION_REVERSED",
            entityType: credit ? "CreditTransaction" : "Payment",
            entityId: original.id,
            description: "Financial transaction reversed; the original amount remains unchanged.",
            beforeData: {
              customerId: original.customerId,
              amount: original.amount,
              status: "ACTIVE",
            },
            afterData: {
              status: "REVERSED",
              reason: parsed.data.reason,
              resultingBalance,
            },
          },
          tx,
        );
        return { customerId: original.customerId };
      },
      { isolationLevel: "Serializable" },
    );
  } catch (error) {
    return actionError(error);
  }
  revalidatePath("/dashboard");
  revalidatePath("/customers");
  revalidatePath(`/customers/${result.customerId}`);
  redirect(`/customers/${result.customerId}?reversed=1`);
}

export async function queueManualReminderAction(
  _: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "send_reminders");
  const parsed = manualReminderSchema.safeParse({ customerId: formData.get("customerId") });
  if (!parsed.success) return invalidState(parsed.error);
  const limit = checkRateLimit(
    `manual-sms:${actor.business.id}:${parsed.data.customerId}`,
    5,
    60 * 60 * 1000,
  );
  if (!limit.allowed) {
    return {
      message: `Too many reminders for this customer. Try again in ${limit.retryAfterSeconds} seconds.`,
    };
  }

  try {
    const customer = await prisma.customer.findFirst({
      where: { id: parsed.data.customerId, businessId: actor.business.id, active: true },
    });
    const phoneNumber = customer?.phone ?? customer?.normalizedPhone;
    if (!customer || !phoneNumber) {
      return { message: "Add a valid Tanzanian mobile number before sending a reminder." };
    }
    const balanceTzs = await getCustomerBalanceForBusiness(actor.business.id, customer.id);
    if (balanceTzs === null || balanceTzs <= 0) {
      return { message: "This customer has no outstanding balance." };
    }
    await prisma.$transaction(async (tx) => {
      const message = reminderText(
        customer.preferredLanguage,
        actor.business.businessName,
        customer.fullName,
        balanceTzs,
      );
      const reminder = await tx.reminder.create({
        data: {
          businessId: actor.business.id,
          customerId: customer.id,
          kind: "MANUAL",
          scheduledAt: new Date(),
          message,
          idempotencyKey: `manual-reminder:${randomUUID()}`,
          createdById: actor.user.id,
        },
      });
      const sms = await tx.smsMessage.create({
        data: {
          businessId: actor.business.id,
          customerId: customer.id,
          reminderId: reminder.id,
          type: "REMINDER",
          phoneNumber,
          senderId: actor.business.smsSenderId ?? process.env.SMS_SENDER_ID ?? null,
          message,
          idempotencyKey: `manual-reminder-message:${reminder.id}`,
          scheduledAt: new Date(),
          createdById: actor.user.id,
        },
      });
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: "MANUAL_REMINDER_QUEUED",
          entityType: "Reminder",
          entityId: reminder.id,
          description: "Manual SMS reminder queued.",
          afterData: { customerId: customer.id, balanceTzs, smsMessageId: sms.id },
        },
        tx,
      );
    });
    revalidatePath(`/customers/${customer.id}`);
    return { success: true, message: "Reminder queued. It will be sent shortly." };
  } catch (error) {
    return actionError(error);
  }
}

// Makes the public action module expose the shared history type in generated API
// docs without moving financial logic into a client component.
export type { CustomerTransactionHistoryItem };

type ApprovalCustomer = {
  id: string;
  fullName: string;
  reminderMode: "SMS" | "FINAL_ONLY" | "NONE";
  preferredLanguage: "EN" | "SW";
  phone?: string | null;
  normalizedPhone?: string | null;
  email?: string | null;
};

/** Creates the credit an owner has approved, reusing the normal bookkeeping. */
async function persistApprovedCredit(
  tx: Prisma.TransactionClient,
  actor: Awaited<ReturnType<typeof requireActor>>,
  input: {
    customer: ApprovalCustomer;
    totalTzs: number;
    dueDate: Date;
    description: string | null;
    lines: ParsedCreditLine[];
    idempotencyKey: string;
  },
) {
  const transaction = await tx.creditTransaction.create({
    data: {
      businessId: actor.business.id,
      customerId: input.customer.id,
      transactionNumber: documentNumber("CR"),
      amount: input.totalTzs,
      dueDate: input.dueDate,
      description: input.description,
      createdById: actor.user.id,
      idempotencyKey: input.idempotencyKey,
    },
  });

  if (input.lines.length) {
    await tx.creditLineItem.createMany({
      data: input.lines.map((line, index) => ({
        businessId: actor.business.id,
        creditId: transaction.id,
        productId: line.productId,
        nameSnapshot: line.name,
        unitPriceTzs: line.unitPriceTzs,
        quantity: line.quantity,
        lineTotalTzs: line.unitPriceTzs * line.quantity,
        position: index,
      })),
    });
  }

  await scheduleCreditReminders(tx, {
    business: actor.business,
    customer: input.customer,
    creditTransactionId: transaction.id,
    dueDate: input.dueDate,
    createdById: actor.user.id,
  });

  // The approved credit also gets its receipts.
  const balanceAfter = await getCustomerBalanceForBusiness(
    actor.business.id,
    input.customer.id,
    tx,
  );
  if (creditReceiptsEnabled(actor.business)) {
    await queueCreditConfirmation(tx, {
      businessId: actor.business.id,
      customerId: input.customer.id,
      creditId: transaction.id,
      phoneNumber: input.customer.phone ?? input.customer.normalizedPhone ?? null,
      senderId: actor.business.smsSenderId ?? process.env.SMS_SENDER_ID ?? null,
      locale: input.customer.preferredLanguage,
      businessName: actor.business.businessName,
      customerName: input.customer.fullName,
      amountTzs: transaction.amount,
      balanceTzs: balanceAfter ?? 0,
      reference: transaction.transactionNumber,
      createdById: actor.user.id,
    });
  }
  await queueEmailReceipt(tx, {
    business: actor.business,
    customer: {
      id: input.customer.id,
      fullName: input.customer.fullName,
      email: input.customer.email ?? null,
      preferredLanguage: input.customer.preferredLanguage,
    },
    kind: "CREDIT_RECEIPT",
    amountTzs: transaction.amount,
    balanceTzs: balanceAfter ?? 0,
    reference: transaction.transactionNumber,
    recordId: transaction.id,
  });

  return transaction;
}

export async function approveCreditApprovalAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_customers");
  if (actor.membership.role !== "OWNER") redirect("/credit?approval=denied");

  const approvalId = String(formData.get("approvalId") ?? "");
  let customerId = "";
  try {
    await prisma.$transaction(async (tx) => {
      const approval = await tx.creditApproval.findFirst({
        where: {
          id: approvalId,
          businessId: actor.business.id,
          status: "PENDING",
        },
      });
      if (!approval) throw new Error("This request is no longer waiting for approval.");
      const customer = await tx.customer.findFirst({
        where: { id: approval.customerId, businessId: actor.business.id, active: true },
      });
      if (!customer) throw new Error("Customer was not found or is archived.");
      customerId = customer.id;

      const lines = (approval.items as unknown as ParsedCreditLine[] | null) ?? [];
      const transaction = await persistApprovedCredit(tx, actor, {
        customer,
        totalTzs: approval.amountTzs,
        dueDate: approval.dueDate,
        description: approval.description,
        lines,
        idempotencyKey: `${approval.idempotencyKey}:approved`,
      });

      await tx.creditApproval.update({
        where: { id: approval.id },
        data: {
          status: "APPROVED",
          decidedById: actor.user.id,
          decidedAt: new Date(),
          creditId: transaction.id,
        },
      });
      await writeAuditLog(
        {
          businessId: actor.business.id,
          actorId: actor.user.id,
          action: "CREDIT_APPROVED",
          entityType: "CreditApproval",
          entityId: approval.id,
          description: "Owner approved a credit above the customer limit.",
          afterData: {
            creditId: transaction.id,
            customerId: customer.id,
            amount: approval.amountTzs,
          },
        },
        tx,
      );
    });
  } catch (error) {
    console.error("Credit approval failed", error);
    redirect("/credit?approval=error");
  }

  revalidatePath("/credit");
  revalidatePath("/dashboard");
  if (customerId) revalidatePath(`/customers/${customerId}`);
  redirect("/credit?approval=approved");
}

export async function rejectCreditApprovalAction(formData: FormData): Promise<void> {
  await assertSameOrigin();
  const actor = await requireActor();
  assertPermission(actor.membership.role, "manage_customers");
  if (actor.membership.role !== "OWNER") redirect("/credit?approval=denied");

  const approvalId = String(formData.get("approvalId") ?? "");
  const updated = await prisma.creditApproval.updateMany({
    where: { id: approvalId, businessId: actor.business.id, status: "PENDING" },
    data: { status: "REJECTED", decidedById: actor.user.id, decidedAt: new Date() },
  });
  if (updated.count) {
    await writeAuditLog({
      businessId: actor.business.id,
      actorId: actor.user.id,
      action: "CREDIT_REJECTED",
      entityType: "CreditApproval",
      entityId: approvalId,
      description: "Owner rejected a credit above the customer limit.",
    });
  }

  revalidatePath("/credit");
  redirect("/credit?approval=rejected");
}
