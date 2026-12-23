import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { getBillingSummary, listBillingPayments, parseBillingFilters } from "@/lib/admin/data";
import {
  formatAdminDateTime,
  formatTzs,
  planLabel,
  shortReference,
  statusTone,
} from "@/lib/admin/format";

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
  const filters = parseBillingFilters(await searchParams);
  const [summary, payments] = await Promise.all([
    getBillingSummary(),
    listBillingPayments(filters),
  ]);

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
