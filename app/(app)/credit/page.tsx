import Link from "next/link";
import { approveCreditApprovalAction, rejectCreditApprovalAction } from "@/app/actions/ledger";
import { FlashMessage } from "@/components/flash-message";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { EmptyState } from "@/components/empty-state";
import { FinancialStatusBadge } from "@/components/financial-status-badge";
import { PageHeader } from "@/components/page-header";
import { Pagination } from "@/components/pagination";
import { formatDate, formatTzs } from "@/lib/formatters";
import {
  CREDIT_FILTERS,
  getCreditList,
  PAGE_SIZE,
  parsePage,
  pickFilter,
  type CreditFilter,
} from "@/lib/ledger-data";
import { requireActor } from "@/lib/tenant";

const filterLabels: Record<CreditFilter, string> = {
  all: "All",
  active: "Active",
  overdue: "Overdue",
  "due-soon": "Due soon",
  reversed: "Reversed",
};

function creditHref(input: { q?: string; filter?: CreditFilter }) {
  const params = new URLSearchParams();
  if (input.q) params.set("q", input.q);
  if (input.filter && input.filter !== "all") params.set("filter", input.filter);
  const suffix = params.toString();
  return suffix ? `/credit?${suffix}` : "/credit";
}

export default async function CreditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; page?: string; approval?: string }>;
}) {
  const actor = await requireActor();
  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const filter = pickFilter(params.filter, CREDIT_FILTERS, "all");
  const page = parsePage(params.page);
  const credits = await getCreditList(actor.business.id, { q: query, filter, page });
  const hasFilters = Boolean(query) || filter !== "all";
  const approvals =
    actor.membership.role === "OWNER"
      ? await prisma.creditApproval.findMany({
          where: { businessId: actor.business.id, status: "PENDING" },
          orderBy: { createdAt: "asc" },
          take: 10,
          include: {
            customer: { select: { fullName: true, customerNumber: true } },
            requestedBy: { select: { name: true } },
          },
        })
      : [];
  const approvalFlash =
    params.approval === "approved"
      ? { tone: "success" as const, text: "Credit approved and recorded." }
      : params.approval === "rejected"
        ? { tone: "info" as const, text: "Request rejected." }
        : params.approval === "denied"
          ? { tone: "warning" as const, text: "Only the owner can approve these requests." }
          : params.approval === "error"
            ? { tone: "warning" as const, text: "That request could not be approved." }
            : null;

  return (
    <>
      <PageHeader
        title="Credit"
        description="Everything you have given on credit, newest first."
        actions={
          <Link className="btn-primary" href="/credits/new">
            + Record credit
          </Link>
        }
      />
      {approvalFlash ? (
        <FlashMessage message={approvalFlash.text} tone={approvalFlash.tone} />
      ) : null}
      {approvals.length ? (
        <Card>
          <div className="card-heading">
            <h2>Waiting for your approval</h2>
          </div>
          <ul className="approval-list">
            {approvals.map((approval) => (
              <li key={approval.id}>
                <div>
                  <strong>{approval.customer.fullName}</strong>{" "}
                  <span className="row-subtitle">{approval.customer.customerNumber}</span>
                  <p className="row-subtitle">
                    {formatTzs(approval.amountTzs)} · due {formatDate(approval.dueDate)} · asked by{" "}
                    {approval.requestedBy?.name ?? "staff"}
                    {approval.description ? ` · ${approval.description}` : ""}
                  </p>
                </div>
                <div className="approval-actions">
                  <form action={approveCreditApprovalAction}>
                    <input type="hidden" name="approvalId" value={approval.id} />
                    <button className="btn-primary product-restore" type="submit">
                      Approve
                    </button>
                  </form>
                  <form action={rejectCreditApprovalAction}>
                    <input type="hidden" name="approvalId" value={approval.id} />
                    <button className="btn-secondary product-restore" type="submit">
                      Reject
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <section className="customer-list-controls" aria-label="Credit search and filters">
        <form className="search-form">
          <input
            className="search-input"
            name="q"
            defaultValue={query}
            placeholder="Search customer, number or description"
            aria-label="Search credit records"
          />
          {filter !== "all" ? <input type="hidden" name="filter" value={filter} /> : null}
          <button className="btn-secondary" type="submit">
            Search
          </button>
          {hasFilters ? (
            <Link className="text-button" href="/credit">
              Clear
            </Link>
          ) : null}
        </form>
        <nav className="filter-pills" aria-label="Filter credit records">
          {CREDIT_FILTERS.map((value) => (
            <Link
              key={value}
              className={filter === value ? "filter-pill active" : "filter-pill"}
              href={creditHref({ q: query, filter: value })}
            >
              {filterLabels[value]}
            </Link>
          ))}
        </nav>
      </section>
      {credits.rows.length ? (
        <>
          <div className="table-wrap">
            <table className="data-table ledger-table">
              <thead>
                <tr>
                  <th>Credit date</th>
                  <th>Customer</th>
                  <th>Amount</th>
                  <th>Due date</th>
                  <th>Description</th>
                  <th>Recorded by</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {credits.rows.map((credit) => (
                  <tr
                    key={credit.id}
                    className={credit.status === "ACTIVE" ? undefined : "ledger-reversed"}
                  >
                    <td>{formatDate(credit.transactionDate)}</td>
                    <td>
                      <Link
                        className="table-primary-link"
                        href={`/customers/${credit.customer.id}`}
                      >
                        {credit.customer.fullName}
                      </Link>
                      <span className="table-secondary">{credit.customer.customerNumber}</span>
                    </td>
                    <td className="money-cell">{formatTzs(credit.amount)}</td>
                    <td>
                      {credit.dueDate ? (
                        formatDate(credit.dueDate)
                      ) : (
                        <span className="table-subtle">No due date</span>
                      )}
                    </td>
                    <td>
                      {credit.description ? (
                        <span className="table-note">{credit.description}</span>
                      ) : (
                        <span className="table-subtle">—</span>
                      )}
                    </td>
                    <td>{credit.createdBy?.name ?? "—"}</td>
                    <td>
                      <FinancialStatusBadge status={credit.status} />
                      {credit.reversalReason ? (
                        <span className="table-secondary">{credit.reversalReason}</span>
                      ) : null}
                    </td>
                    <td>
                      <div className="table-actions">
                        <Link href={`/customers/${credit.customer.id}`}>View customer</Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="report-note">
            Showing credits {(credits.page - 1) * PAGE_SIZE + 1}–
            {(credits.page - 1) * PAGE_SIZE + credits.rows.length} of {credits.total}. Reversed and
            cancelled credits stay visible for the audit trail.
          </p>
          <Pagination
            page={credits.page}
            pageCount={credits.pageCount}
            basePath="/credit"
            params={{ q: query, filter: filter === "all" ? undefined : filter }}
          />
        </>
      ) : (
        <EmptyState
          title={hasFilters ? "No matching credit records" : "No credit recorded yet"}
          description={
            hasFilters
              ? "Try another search or clear the filter."
              : "Record what a customer took on credit and it will appear here."
          }
          actionHref={hasFilters ? "/credit" : "/credits/new"}
          actionLabel={hasFilters ? "Show all credit" : "Record credit"}
        />
      )}
    </>
  );
}
