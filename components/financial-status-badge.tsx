import type { FinancialStatus, ReminderStatus, SmsStatus } from "@prisma/client";

const financialLabels: Record<FinancialStatus, string> = {
  ACTIVE: "Active",
  REVERSED: "Reversed",
  CANCELLED: "Cancelled",
};

export function FinancialStatusBadge({ status }: { status: FinancialStatus }) {
  return (
    <span className={`status-badge status-${status.toLowerCase()}`}>{financialLabels[status]}</span>
  );
}

const reminderLabels: Record<ReminderStatus, string> = {
  PENDING: "Pending",
  SENT: "Sent",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

export function ReminderStatusBadge({ status }: { status: ReminderStatus }) {
  return (
    <span className={`status-badge status-${status.toLowerCase()}`}>{reminderLabels[status]}</span>
  );
}

const smsLabels: Record<SmsStatus, string> = {
  QUEUED: "Queued",
  PROCESSING: "Processing",
  SENT: "Sent",
  DELIVERED: "Delivered",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
};

export function SmsStatusBadge({ status }: { status: SmsStatus }) {
  return <span className={`status-badge status-${status.toLowerCase()}`}>{smsLabels[status]}</span>;
}
