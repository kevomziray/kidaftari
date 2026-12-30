import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { StepUpForm } from "@/components/platform-admin/admin-forms";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import {
  firstParam,
  getBillingSummary,
  listBillingPayments,
  parseBillingFilters,
} from "@/lib/admin/data";
import { listPendingBillingPayments } from "@/lib/admin/operations-data";
import {
  formatAdminDateTime,
  formatTzs,
  planLabel,
  shortReference,
  statusTone,
} from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";
import {
  confirmBillingPaymentAction,
  deletePaymentAction,
  markPaymentNotReceivedAction,
} from "@/app/platform-admin/operations-actions";

export const metadata: Metadata = { title: "Billing" };

function billingHref(filters: { status: string; provider: string }, page: number) {
  const params = new URLSearchParams();
  if (filters.status) params.set("status", filters.status);
  if (filters.provider) params.set("provider", filters.provider);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/platform-admin/billing${query ? `?${query}` : ""}`;
}

export default async function PlatformAdminBillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("billing:read");
  if (!gate.allowed) return <AdminForbidden section="billing" />;
  const rawParams = await searchParams;
  const filters = parseBillingFilters(rawParams);
  const actor = gate.actor;
  const canManageBilling = hasAdminPermission(actor.role, "billing:manage");
  const stepUp = await hasRecentAdminStepUp(actor);
  const [summary, payments, pending] = await Promise.all([
    getBillingSummary(),
    listBillingPayments(filters),
    canManageBilling ? listPendingBillingPayments() : Promise.resolve([]),
  ]);
  const op = firstParam(rawParams.op);
  const error = firstParam(rawParams.error);
  const successMessages: Record<string, string> = {
    paymentConfirmed: "Payment marked as paid and applied.",
    notReceived: "Payment cancelled as not received. The owner was texted to pay again.",
    paymentDeleted: "Unpaid payment record deleted.",
  };
  const errorMessages: Record<string, string> = {
    stepup: "Confirm your admin password to unlock payment changes.",
    permission: "Your role does not have permission for that action.",
    missing: "That record was not found.",
    cannot: "Only a pending payment can be cancelled, and only unpaid records can be deleted.",
    failed: "The action could not be completed. Try again.",
  };
  const flash = error ? errorMessages[error] : op ? successMessages[op] : null;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Billing &amp; payments</h1>
          <p>
            Platform subscription and SMS top-up payment attempts from the existing billing records.
            Customer payments recorded by shops are never shown here.
          </p>
        </div>
      </div>

      {flash ? (
        <p
          className={`pa-message ${error ? "pa-message-error" : "pa-message-success"}`}
          role={error ? "alert" : "status"}
        >
          {flash}
        </p>
      ) : null}

      {canManageBilling ? (
        <div className="pa-card">
          <h2>Pending payments</h2>
          <p className="pa-card-sub">
            Mark paid applies the plan or SMS credits. Not received cancels the attempt and texts
            the owner to pay again. Delete removes an unpaid record. These actions are audited.
          </p>
          {!stepUp ? (
            <StepUpForm />
          ) : pending.length ? (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Shop</th>
                    <th>What</th>
                    <th>Amount</th>
                    <th>Period</th>
                    <th>Phone</th>
                    <th>Created</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pending.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        <Link href={`/platform-admin/businesses/${payment.business.id}`}>
                          {payment.business.businessName}
                        </Link>
                      </td>
                      <td>
                        {payment.purpose === "SUBSCRIPTION"
                          ? `${payment.plan ? planLabel(payment.plan) : "Plan"} subscription`
                          : `${payment.credits ?? 0} SMS credits`}
                      </td>
                      <td>{formatTzs(payment.amountTzs)}</td>
                      <td>{payment.cycle === "ANNUAL" ? "yearly" : "monthly"}</td>
                      <td>{payment.payerPhoneMasked}</td>
                      <td>{formatAdminDateTime(payment.createdAt)}</td>
                      <td>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          <form action={confirmBillingPaymentAction}>
                            <input type="hidden" name="paymentId" value={payment.id} />
                            <button type="submit" className="pa-btn pa-btn-secondary">
                              Mark paid
                            </button>
                          </form>
                          <form action={markPaymentNotReceivedAction}>
                            <input type="hidden" name="paymentId" value={payment.id} />
                            <button type="submit" className="pa-btn pa-btn-secondary">
                              Not received
                            </button>
                          </form>
                          <form action={deletePaymentAction}>
                            <input type="hidden" name="paymentId" value={payment.id} />
                            <button type="submit" className="pa-btn pa-btn-danger">
                              Delete
                            </button>
                          </form>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pa-muted">No pending payments.</p>
          )}
        </div>
      ) : null}

      <div className="pa-grid pa-grid-4">
        <div className="pa-stat">
          <span>Collected</span>
          <strong>{formatTzs(summary.paid.amountTzs)}</strong>
          <small>{summary.paid.count} paid records</small>
        </div>
        <div className="pa-stat">
          <span>Pending attempts</span>
          <strong>{formatTzs(summary.pending.amountTzs)}</strong>
          <small>{summary.pending.count} payments</small>
        </div>
        <div className="pa-stat">
          <span>Failed attempts</span>
          <strong>{formatTzs(summary.failed.amountTzs)}</strong>
          <small>{summary.failed.count} payments</small>
        </div>
        <div className="pa-stat">
          <span>Cancelled</span>
          <strong>{formatTzs(summary.cancelled.amountTzs)}</strong>
          <small>{summary.cancelled.count} payments</small>
        </div>
      </div>

      <form className="pa-filters" method="get">
        <label className="pa-field">
          <span>Status</span>
          <select name="status" defaultValue={filters.status}>
            <option value="">All statuses</option>
            <option value="PAID">Paid</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
        </label>
        <label className="pa-field">
          <span>Provider</span>
          <input name="provider" defaultValue={filters.provider} placeholder="e.g. palmpesa" />
        </label>
        <button type="submit" className="pa-btn pa-btn-primary">
          Apply
        </button>
        <Link href="/platform-admin/billing" className="pa-btn pa-btn-secondary">
          Reset
        </Link>
      </form>

      <div className="pa-card">
        <h2>Payment records</h2>
        <p className="pa-card-sub">
          Provider secrets and raw provider payloads are never displayed. Payer phone numbers are
          masked.
        </p>
        {payments.rows.length ? (
          <>
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Created</th>
                    <th>Business</th>
                    <th>Purpose</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Provider</th>
                    <th>Provider reference</th>
                    <th>Payer phone</th>
                    <th>Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.rows.map((payment) => (
                    <tr key={payment.id}>
                      <td>{formatAdminDateTime(payment.createdAt)}</td>
                      <td>
                        <Link href={`/platform-admin/businesses/${payment.business.id}`}>
                          {payment.business.businessName}
                        </Link>
                      </td>
                      <td>
                        {payment.purpose === "SMS_TOPUP" ? "SMS top-up" : "Subscription"}
                        {payment.plan ? ` · ${planLabel(payment.plan)}` : ""}
                        {payment.cycle ? ` · ${payment.cycle}` : ""}
                        {payment.credits ? ` · ${payment.credits} SMS` : ""}
                      </td>
                      <td>{formatTzs(payment.amountTzs)}</td>
                      <td>
                        <span className={`pa-badge pa-badge-${statusTone(payment.status)}`}>
                          {payment.status}
                        </span>
                      </td>
                      <td>{payment.provider}</td>
                      <td>
                        <span className="pa-mono" title={payment.providerReference ?? undefined}>
                          {shortReference(payment.providerReference)}
                        </span>
                        {payment.providerEventId ? (
                          <div className="pa-muted" style={{ fontSize: 11 }}>
                            callback event recorded
                          </div>
                        ) : null}
                      </td>
                      <td>{payment.payerPhoneMasked}</td>
                      <td>{formatAdminDateTime(payment.paidAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pa-pagination">
              <span>
                Page {payments.page} of {payments.totalPages} ({payments.total} records)
              </span>
              <div>
                {payments.page > 1 ? (
                  <Link
                    className="pa-btn pa-btn-secondary"
                    href={billingHref(filters, payments.page - 1)}
                  >
                    Previous
                  </Link>
                ) : null}
                {payments.page < payments.totalPages ? (
                  <Link
                    className="pa-btn pa-btn-secondary"
                    href={billingHref(filters, payments.page + 1)}
                  >
                    Next
                  </Link>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <p className="pa-empty">No billing records match these filters.</p>
        )}
      </div>

      <div className="pa-card">
        <h2>Read-only finance</h2>
        <ul className="pa-gaps">
          {summary.dataGaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
          <li>
            Refunds, price changes, credits and subscription adjustments have no approved safe
            command exposed to this console, so no actions are provided.
          </li>
        </ul>
      </div>
    </>
  );
}
