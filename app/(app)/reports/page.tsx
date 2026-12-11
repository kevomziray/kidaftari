import Link from "next/link";
import { CustomerStatusBadge } from "@/components/customer-status-badge";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { formatTzs } from "@/lib/formatters";
import { getReportSummary } from "@/lib/ledger-data";
import { requirePermission } from "@/lib/tenant";

function share(amount: number, total: number) {
  if (total <= 0) return "0%";
  return `${Math.round((amount / total) * 100)}%`;
}

export default async function ReportsPage() {
  const actor = await requirePermission("view_reports");
  const report = await getReportSummary(actor.business.id);
  const agingTotal = report.aging.reduce((sum, bucket) => sum + bucket.amountTzs, 0);

  return (
    <>
      <PageHeader
        title="Reports"
        description="What customers owe, how old it is, and what you have collected."
      />
      <section className="report-grid" aria-label="Business totals">
        <article className="report-card">
          <span>Outstanding</span>
          <strong>{formatTzs(report.outstandingTzs)}</strong>
          <small>
            {report.customersWithBalance} customer{report.customersWithBalance === 1 ? "" : "s"}{" "}
            with a balance
          </small>
        </article>
        <article className="report-card">
          <span>Collected today</span>
          <strong>{formatTzs(report.collectedTodayTzs)}</strong>
          <small>Last 7 days: {formatTzs(report.collectedWeekTzs)}</small>
        </article>
        <article className="report-card">
          <span>Collected this month</span>
          <strong>{formatTzs(report.collectedMonthTzs)}</strong>
          <small>Active payments only</small>
        </article>
        <article className="report-card">
          <span>Credit issued this month</span>
          <strong>{formatTzs(report.issuedMonthTzs)}</strong>
          <small>New credit, excluding reversals</small>
        </article>
      </section>
      {report.outstandingTzs > 0 ? (
        <section className="report-split">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Age of balance</th>
                  <th>Customers</th>
                  <th>Amount</th>
                  <th>Share</th>
                </tr>
              </thead>
              <tbody>
                {report.aging.map((bucket) => (
                  <tr key={bucket.key}>
                    <td>{bucket.label}</td>
                    <td>{bucket.count}</td>
                    <td className="money-cell">{formatTzs(bucket.amountTzs)}</td>
                    <td>{share(bucket.amountTzs, agingTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="report-note">
              Each customer&apos;s balance is aged by the due date of their oldest outstanding
              credit. Payments are applied to the oldest credit first.
            </p>
          </div>
          <div className="card">
            <div className="card-heading">
              <h2>Largest balances</h2>
              <Link href="/customers?filter=balance">View all</Link>
            </div>
            <div className="list-stack">
              {report.topDebtors.map((customer) => (
                <Link className="customer-row" href={`/customers/${customer.id}`} key={customer.id}>
                  <span className="row-title">
                    {customer.fullName}
                    <span className="row-subtitle">{customer.customerNumber}</span>
                  </span>
                  <span className="row-amount">
                    {formatTzs(customer.balanceTzs)}
                    <CustomerStatusBadge status={customer.status} />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      ) : (
        <EmptyState
          title="Nothing outstanding"
          description="Every customer balance is settled, so there is no aging to report yet."
          actionHref="/customers"
          actionLabel="View customers"
        />
      )}
    </>
  );
}
