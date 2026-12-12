import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { ReminderStatusBadge, SmsStatusBadge } from "@/components/financial-status-badge";
import { formatDateTime, phoneForDisplay } from "@/lib/formatters";
import {
  getReminderList,
  parsePage,
  pickFilter,
  REMINDER_STATUS_FILTERS,
  reminderKindLabels,
  type ReminderStatusFilter,
} from "@/lib/ledger-data";
import { requirePermission } from "@/lib/tenant";

const statusLabels: Record<ReminderStatusFilter, string> = {
  all: "All",
  pending: "Pending",
  sent: "Sent",
  failed: "Failed",
  cancelled: "Cancelled",
};

function remindersHref(status: ReminderStatusFilter) {
  return status === "all" ? "/reminders" : `/reminders?status=${status}`;
}

export default async function RemindersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  const actor = await requirePermission("configure_reminders");
  const params = await searchParams;
  const status = pickFilter(params.status, REMINDER_STATUS_FILTERS, "all");
  const page = parsePage(params.page);
  const reminders = await getReminderList(actor.business.id, { status, page });
  const schedulerConfigured = Boolean(process.env.CRON_SECRET);

  return (
    <>
      <PageHeader
        title="Reminders"
        description="Scheduled and sent payment reminders for your customers."
        actions={
          <Link className="btn-secondary" href="/settings">
            Reminder settings
          </Link>
        }
      />
      {actor.business.smsCredits <= 0 ? (
        <p className="notice notice-warning">
          No SMS credits left. Scheduled reminders will be marked failed until you top up.{" "}
          <Link href="/billing" className="notice-link">
            Buy SMS credits
          </Link>
        </p>
      ) : null}
      <p className={schedulerConfigured ? "notice" : "notice notice-warning"}>
        {schedulerConfigured
          ? "A scheduled worker processes due reminders and queued SMS in small batches. Delivery status appears in the Delivery column below."
          : "The scheduler secret (CRON_SECRET) is not configured, so reminders will queue but will not be sent."}
      </p>
      <nav className="filter-pills" aria-label="Filter reminders" style={{ margin: "18px 0" }}>
        {REMINDER_STATUS_FILTERS.map((value) => (
          <Link
            key={value}
            className={status === value ? "filter-pill active" : "filter-pill"}
            href={remindersHref(value)}
          >
            {statusLabels[value]}
          </Link>
        ))}
      </nav>
      {reminders.rows.length ? (
        <>
          <div className="table-wrap">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>Scheduled</th>
                  <th>Customer</th>
                  <th>Kind</th>
                  <th>Recipient</th>
                  <th>Message</th>
                  <th>Status</th>
                  <th>Delivery</th>
                </tr>
              </thead>
              <tbody>
                {reminders.rows.map((reminder) => (
                  <tr key={reminder.id}>
                    <td>{formatDateTime(reminder.scheduledAt)}</td>
                    <td>
                      <Link
                        className="table-primary-link"
                        href={`/customers/${reminder.customer.id}`}
                      >
                        {reminder.customer.fullName}
                      </Link>
                      <span className="table-secondary">{reminder.customer.customerNumber}</span>
                    </td>
                    <td>{reminderKindLabels[reminder.kind]}</td>
                    <td>
                      {reminder.phoneNumber ? (
                        phoneForDisplay(reminder.phoneNumber)
                      ) : (
                        <span className="table-subtle">No phone number</span>
                      )}
                    </td>
                    <td>
                      <span className="table-note">{reminder.message}</span>
                    </td>
                    <td>
                      <ReminderStatusBadge status={reminder.status} />
                      {reminder.failureReason ? (
                        <span className="table-secondary">{reminder.failureReason}</span>
                      ) : null}
                    </td>
                    <td>
                      {reminder.smsMessage ? (
                        <>
                          <SmsStatusBadge status={reminder.smsMessage.status} />
                          {reminder.smsMessage.failureReason ? (
                            <span className="table-secondary">
                              {reminder.smsMessage.failureReason}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="table-subtle">Not queued</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="report-note">
            Showing {reminders.rows.length} of {reminders.total} reminders.
          </p>
          <Pagination
            page={reminders.page}
            pageCount={reminders.pageCount}
            basePath="/reminders"
            params={{ status: status === "all" ? undefined : status }}
          />
        </>
      ) : (
        <EmptyState
          title={
            status === "all"
              ? "No reminders yet"
              : `No ${statusLabels[status].toLowerCase()} reminders`
          }
          description={
            status === "all"
              ? "Reminders are scheduled automatically when you record credit with a due date."
              : "Try another status filter."
          }
          actionHref={status === "all" ? "/credits/new" : "/reminders"}
          actionLabel={status === "all" ? "Record credit" : "Show all reminders"}
        />
      )}
    </>
  );
}
