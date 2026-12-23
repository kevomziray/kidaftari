import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { SupportReviewForm } from "@/components/platform-admin/admin-forms";
import { requireAdminPage } from "@/lib/admin/auth";
import { firstParam, listSupportRequests } from "@/lib/admin/data";
import { formatAdminDate, formatAdminDateTime, statusTone } from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";

export const metadata: Metadata = { title: "Support & notes" };

export default async function PlatformAdminSupportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("support:read");
  if (!gate.allowed) return <AdminForbidden section="support requests" />;
  const params = await searchParams;
  const pageNumber = Number(firstParam(params.page));
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1;
  const support = await listSupportRequests({ page });
  const canApprove = hasAdminPermission(gate.actor.role, "support:approve");

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Support access requests</h1>
          <p>
            Request tracking only: reason, scope, reference, requested expiry and approval state.
            These records never grant access to tenant data. Internal notes are created on each
            business page.
          </p>
        </div>
      </div>

      <div className="pa-card">
        <h2>{support.total} request(s)</h2>
        <p className="pa-card-sub">
          Create a request from a business page. Approval is a recorded tracking decision, not an
          access grant.
        </p>
        {support.rows.length ? (
          <ul className="pa-note-list">
            {support.rows.map((request) => (
              <li className="pa-note" key={request.id}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <span className={`pa-badge pa-badge-${statusTone(request.status)}`}>
                    {request.status}
                  </span>
                  {request.businessName ? (
                    <Link href={`/platform-admin/businesses/${request.businessId}`}>
                      <strong>{request.businessName}</strong>
                    </Link>
                  ) : (
                    <span className="pa-mono">{request.businessId}</span>
                  )}
                </div>
                <p style={{ marginTop: 6 }}>{request.reason}</p>
                <dl className="pa-details">
                  <dt>Scope</dt>
                  <dd>{request.scope}</dd>
                  <dt>Requested by</dt>
                  <dd>
                    {request.requestedBy.name} ({request.requestedBy.role}) ·{" "}
                    {formatAdminDateTime(request.createdAt)}
                  </dd>
                  <dt>Reference</dt>
                  <dd>{request.reference ?? "—"}</dd>
                  <dt>Requested expiry</dt>
                  <dd>{formatAdminDate(request.requestedExpiresAt)}</dd>
                  <dt>Decision</dt>
                  <dd>
                    {request.reviewedBy
                      ? `${request.reviewedBy.name} · ${formatAdminDateTime(request.reviewedAt)}`
                      : "Not reviewed"}
                    {request.reviewNote ? ` · ${request.reviewNote}` : ""}
                  </dd>
                </dl>
                {canApprove && request.status === "REQUESTED" ? (
                  <div style={{ marginTop: 10 }}>
                    <SupportReviewForm requestId={request.id} currentStatus={request.status} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="pa-empty">No support requests recorded.</p>
        )}
        {support.totalPages > 1 ? (
          <div className="pa-pagination">
            <span>
              Page {support.page} of {support.totalPages}
            </span>
            <div>
              {support.page > 1 ? (
                <Link
                  className="pa-btn pa-btn-secondary"
                  href={`/platform-admin/support?page=${support.page - 1}`}
                >
                  Previous
                </Link>
              ) : null}
              {support.page < support.totalPages ? (
                <Link
                  className="pa-btn pa-btn-secondary"
                  href={`/platform-admin/support?page=${support.page + 1}`}
                >
                  Next
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="pa-card">
        <h2>No access is granted</h2>
        <p className="pa-card-sub">
          KREDOO has no approved, audited support-session or impersonation mechanism exposed to this
          console. A request or approval here is purely a record for future review.
        </p>
      </div>
    </>
  );
}
