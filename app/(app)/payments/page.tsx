import Link from "next/link";
import { EmptyState } from "@/components/empty-state";
import { FinancialStatusBadge } from "@/components/financial-status-badge";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { formatDate, formatTzs } from "@/lib/formatters";
import {
  getPaymentList,
  LEDGER_FILTERS,
  PAGE_SIZE,
  parsePage,
  PAYMENT_METHOD_FILTERS,
  pickFilter,
  type LedgerFilter,
  type PaymentMethodFilter,
} from "@/lib/ledger-data";
import { requireActor } from "@/lib/tenant";

const statusLabels: Record<LedgerFilter, string> = {
  all: "All",
  active: "Active",
  reversed: "Reversed",
};

const methodLabels: Record<PaymentMethodFilter, string> = {
  all: "Any method",
  CASH: "Cash",
  MOBILE_MONEY: "Mobile money",
  BANK: "Bank",
  OTHER: "Other",
};

function paymentsHref(input: { q?: string; status?: LedgerFilter; method?: PaymentMethodFilter }) {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.status && input.status !== "all") params.set("status", input.status);
  if (input.method && input.method !== "all") params.set("method", input.method);
  const suffix = params.toString();
  return suffix ? `/payments?${suffix}` : "/payments";
}

export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; method?: string; page?: string }>;
}) {
  const actor = await requireActor();
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const status = pickFilter(params.status, LEDGER_FILTERS, "all");
  const method = pickFilter(params.method, PAYMENT_METHOD_FILTERS, "all");
  const page = parsePage(params.page);
  const payments = await getPaymentList(actor.business.id, { q: query, status, method, page });
  const hasFilters = Boolean(query) || status !== "all" || method !== "all";

  return (
    <>
      <PageHeader
        title="Payments"
        description="Every payment you have recorded, newest first."
        actions={
          <Link className="btn-primary" href="/payments/new">
            + Record payment
          </Link>
        }
      />
      <section className="customer-list-controls" aria-label="Payment search and filters">
        <form className="search-form">
          <input
            className="search-input"
            name="q"
            defaultValue={query}
            placeholder="Search customer, reference or note"
            aria-label="Search payments"
          />
          {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
          <select className="search-input" name="method" defaultValue={method} aria-label="Method">
            {PAYMENT_METHOD_FILTERS.map((value) => (
              <option value={value} key={value}>
                {methodLabels[value]}
              </option>
            ))}
          </select>
          <button className="btn-secondary" type="submit">
            Search
          </button>
          {hasFilters ? (
            <Link className="text-button" href="/payments">
              Clear
            </Link>
          ) : null}
        </form>
        <nav className="filter-pills" aria-label="Filter payments by status">
          {LEDGER_FILTERS.map((value) => (
            <Link
              key={value}
              className={status === value ? "filter-pill active" : "filter-pill"}
              href={paymentsHref({ q: query, status: value, method })}
            >
              {statusLabels[value]}
            </Link>
          ))}
        </nav>
      </section>
      {payments.rows.length ? (
        <>
          <div className="table-wrap">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>Payment date</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Method</th>
                  <th>Reference</th>
                  <th>Recorded by</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {payments.rows.map((payment) => (
                  <tr
                    key={payment.id}
                    className={payment.status === "ACTIVE" ? undefined : "ledger-reversed"}
                  >
                    <td>{formatDate(payment.paymentDate)}</td>
                    <td>
                      <Link
                        className="table-primary-link"
                        href={`/customers/${payment.customer.id}`}
                      >
                        {payment.customer.fullName}
                      </Link>
                      <span className="table-secondary">{payment.customer.customerNumber}</span>
                    </td>
                    <td className="money-cell">{formatTzs(payment.amount)}</td>
                    <td>{methodLabels[payment.paymentMethod]}</td>
                    <td>
                      {payment.reference ? (
                        <span className="table-note">{payment.reference}</span>
                      ) : (
                        <span className="table-subtle">—</span>
                      )}
                    </td>
                    <td>{payment.createdBy?.name ?? "—"}</td>
                    <td>
                      <FinancialStatusBadge status={payment.status} />
                      {payment.reversalReason ? (
                        <span className="table-secondary">{payment.reversalReason}</span>
                      ) : null}
                    </td>
                    <td>
                      <div className="table-actions">
                        <Link href={`/customers/${payment.customer.id}`}>View customer</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="report-note">
            Showing payments {(payments.page - 1) * PAGE_SIZE + 1}–
            {(payments.page - 1) * PAGE_SIZE + payments.rows.length} of {payments.total}. Reversed
            and cancelled payments stay visible for the audit trail.
          </p>
          <Pagination
            page={payments.page}
            pageCount={payments.pageCount}
            basePath="/payments"
            params={{ q: query, status: status === "all" ? undefined : status, method }}
          />
        </>
      ) : (
        <EmptyState
          title={hasFilters ? "No matching payments" : "No payments recorded yet"}
          description={
            hasFilters
              ? "Try a different search, method or status filter."
              : "When a customer pays you, record it here so their balance stays accurate."
          }
          actionHref={hasFilters ? "/payments" : "/payments/new"}
          actionLabel={hasFilters ? "Show all payments" : "Record a payment"}
        />
      )}
    </>
  );
}
