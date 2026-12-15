import type { Locale, Prisma, ReminderMode } from "@prisma/client";
import { addDays, dateAtTanzaniaHour } from "@/lib/dates";
import { finalNoticeText, reminderText } from "@/lib/sms";
import { getCustomerBalanceForBusiness } from "@/server/finance";

type ReminderBusiness = {
  id: string;
  businessName: string;
  remindersEnabled: boolean;
  reminderDaysBeforeDue: number;
  reminderLocalTime: string;
  language: Locale;
  businessPhone?: string | null;
  businessEmail?: string | null;
  plan?: string;
  emailRemindersEnabled?: boolean;
};

type ReminderCustomer = {
  id: string;
  fullName: string;
  reminderMode: ReminderMode;
  preferredLanguage: Locale;
  email?: string | null;
  emailReminderEnabled?: boolean;
};

type ScheduleInput = {
  business: ReminderBusiness;
  customer: ReminderCustomer;
  creditTransactionId: string;
  dueDate: Date | null;
  createdById?: string | null;
};

function scheduledAt(dueDate: Date, daysOffset: number, time: string) {
  const [hour] = time.split(":").map(Number);
  const date = addDays(dueDate, daysOffset);
  return dateAtTanzaniaHour(date, hour || 9);
}

/** Durable reminder jobs are stored with the financial record, never in memory. */
export async function scheduleCreditReminders(db: Prisma.TransactionClient, input: ScheduleInput) {
  const { business, dueDate, customer } = input;
  if (!business.remindersEnabled || !dueDate) return;
  if (customer.reminderMode === "NONE") return;

  const balance = await getCustomerBalanceForBusiness(business.id, customer.id, db);
  if (balance === null || balance <= 0) return;

  // A customer who accepts one notice gets a single message after the due
  // date; everyone else follows the shop's normal schedule.
  const jobs =
    customer.reminderMode === "FINAL_ONLY"
      ? [
          {
            kind: "OVERDUE" as const,
            scheduledAt: scheduledAt(dueDate, 1, business.reminderLocalTime),
            idempotencyKey: `${input.creditTransactionId}:final`,
          },
        ]
      : [
          {
            kind: "DUE_SOON" as const,
            scheduledAt: scheduledAt(
              dueDate,
              -business.reminderDaysBeforeDue,
              business.reminderLocalTime,
            ),
            idempotencyKey: `${input.creditTransactionId}:due-soon`,
          },
          {
            kind: "DUE_TODAY" as const,
            scheduledAt: scheduledAt(dueDate, 0, business.reminderLocalTime),
            idempotencyKey: `${input.creditTransactionId}:due-today`,
          },
        ];

  for (const job of jobs) {
    await db.reminder.upsert({
      where: { idempotencyKey: job.idempotencyKey },
      create: {
        businessId: business.id,
        customerId: customer.id,
        creditTransactionId: input.creditTransactionId,
        kind: job.kind,
        scheduledAt: job.scheduledAt < new Date() ? new Date() : job.scheduledAt,
        message:
          job.kind === "OVERDUE"
            ? finalNoticeText(
                customer.preferredLanguage,
                business.businessName,
                customer.fullName,
                balance,
                dueDate,
              )
            : reminderText(
                customer.preferredLanguage,
                business.businessName,
                customer.fullName,
                balance,
                dueDate,
              ),
        idempotencyKey: job.idempotencyKey,
        createdById: input.createdById ?? null,
      },
      update: {},
    });
  }

  // Email reminders are Pro/Enterprise and per-customer opt-in. The email
  // worker checks eligibility and the balance again before anything is sent.
  const emailEnabled =
    Boolean(business.emailRemindersEnabled) &&
    (business.plan === "PRO" || business.plan === "ENTERPRISE") &&
    Boolean(customer.emailReminderEnabled) &&
    Boolean(customer.email);

  if (emailEnabled && customer.email) {
    for (const job of jobs) {
      const existing = await db.emailReminder.findFirst({
        where: { creditId: input.creditTransactionId, kind: job.kind },
        select: { id: true },
      });
      if (existing) continue;
      await db.emailReminder.create({
        data: {
          businessId: business.id,
          customerId: customer.id,
          creditId: input.creditTransactionId,
          kind: job.kind,
          toEmail: customer.email,
          subject: "",
          body: "",
          amountTzs: balance,
          dueDate,
          sendAt: job.scheduledAt,
          status: "PENDING",
        },
      });
    }
  }
}
