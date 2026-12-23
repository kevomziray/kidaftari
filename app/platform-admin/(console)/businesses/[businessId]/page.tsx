import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import {
  NoteForm,
  SupportRequestForm,
  SupportReviewForm,
} from "@/components/platform-admin/admin-forms";
import { requireAdminPage } from "@/lib/admin/auth";
import {
  getBusinessAuditLog,
  getBusinessDetail,
  listBusinessNotes,
  listSupportRequests,
} from "@/lib/admin/data";
import { formatAdminDate, formatAdminDateTime, planLabel, statusTone } from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";

export const metadata: Metadata = { title: "Business" };

export default async function PlatformAdminBusinessPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const gate = await requireAdminPage("businesses:read");
  if (!gate.allowed) return <AdminForbidden section="this business" />;

  const business = await getBusinessDetail(businessId);
  if (!business) notFound();

  const actor = gate.actor;
  const canReadSupport = hasAdminPermission(actor.role, "support:read");
  const canWriteNote = hasAdminPermission(actor.role, "notes:write");
  const canWriteSupport = hasAdminPermission(actor.role, "support:write");
  const canApproveSupport = hasAdminPermission(actor.role, "support:approve");
  const canReadAudit = hasAdminPermission(actor.role, "audit:read");

  const [notes, support, audit] = await Promise.all([
    canReadSupport ? listBusinessNotes(businessId) : Promise.resolve([]),
    canReadSupport
      ? listSupportRequests({ businessId, page: 1 })
      : Promise.resolve({ rows: [], total: 0, page: 1, totalPages: 1 }),
    canReadAudit ? getBusinessAuditLog(businessId) : Promise.resolve([]),
  ]);

  return (
    <>
      <div className="pa-page-head">
        <div>
          <p className="eyebrow">
            <Link href="/platform-admin/businesses">← Businesses</Link>
          </p>
          <h1>{business.businessName}</h1>
          <p>
            Safe metadata and aggregate usage. This console is read-only for core data: it cannot
            suspend the business, change its plan, grant SMS credits, issue refunds, revoke tenant
            devices or transfer ownership because no approved core command is exposed to it.
          </p>
        </div>
        <span className={`pa-badge pa-badge-${business.active ? "good" : "bad"}`}>
          {business.active ? "active" : "inactive"}
        </span>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Business profile</h2>
          <dl className="pa-details">
            <dt>Tenant ID</dt>
            <dd className="pa-mono">{business.id}</dd>
            <dt>Business phone</dt>
            <dd>{business.businessPhone ?? "—"}</dd>
            <dt>Business email</dt>
            <dd>{business.businessEmail ?? "—"}</dd>
            <dt>Location (free text)</dt>
            <dd>{business.address ?? "—"}</dd>
            <dt>Message language</dt>
            <dd>{business.language}</dd>
            <dt>Registered</dt>
            <dd>{formatAdminDateTime(business.createdAt)}</dd>
            <dt>Onboarding completed</dt>
            <dd>{formatAdminDateTime(business.onboardingCompletedAt)}</dd>
            <dt>Last business record update</dt>
            <dd>{formatAdminDateTime(business.updatedAt)}</dd>
            <dt>Properties / branches</dt>
            <dd>Not modelled in KREDOO</dd>
          </dl>
        </div>

        <div className="pa-card">
          <h2>Owner and access summary</h2>
          <dl className="pa-details">
            <dt>Owner</dt>
            <dd>{business.owner?.name ?? "—"}</dd>
            <dt>Owner phone</dt>
            <dd>{business.owner?.phone ?? "—"}</dd>
            <dt>Owner email</dt>
            <dd>{business.owner?.email ?? "—"}</dd>
            <dt>Owner last sign-in</dt>
            <dd>{formatAdminDateTime(business.owner?.lastLoginAt ?? null)}</dd>
            <dt>Active tenant sessions</dt>
            <dd>{business.activeSessions} (device count only; no tokens or IPs shown)</dd>
            <dt>Users on business</dt>
            <dd>{business.counts.users}</dd>
          </dl>
        </div>

        <div className="pa-card">
          <h2>Subscription summary</h2>
          <dl className="pa-details">
            <dt>Plan</dt>
            <dd>{planLabel(business.plan)}</dd>
            <dt>Next renewal</dt>
            <dd>{formatAdminDateTime(business.planRenewsAt)}</dd>
            <dt>SMS credits</dt>
            <dd>
              {business.smsCredits} (wallet last renewed{" "}
              {formatAdminDate(business.creditsRenewedAt)})
            </dd>
          </dl>
          <p className="pa-card-sub" style={{ marginTop: 12 }}>
            Plan names, prices, limits and credits are shown for oversight only. Changing them is
            not available in this console.
          </p>
        </div>

        <div className="pa-card">
          <h2>Usage counters</h2>
          <dl className="pa-details">
            <dt>Customers</dt>
            <dd>{business.counts.customers}</dd>
            <dt>Credit entries</dt>
            <dd>{business.counts.creditTransactions}</dd>
            <dt>Payments recorded</dt>
            <dd>{business.counts.payments}</dd>
            <dt>Reminders</dt>
            <dd>{business.counts.reminders}</dd>
            <dt>SMS messages</dt>
            <dd>{business.counts.smsMessages}</dd>
          </dl>
          <p className="pa-card-sub" style={{ marginTop: 12 }}>
            Counts only. No customer names, phone numbers, debts, balances, payment histories or SMS
            contents are displayed.
          </p>
        </div>
      </div>

      {canReadSupport ? (
        <div className="pa-grid pa-grid-2">
          <div className="pa-card">
            <h2>Internal notes</h2>
            <p className="pa-card-sub">
              Admin-owned notes. They never change tenant authorization and must not contain
              customer or debt data.
            </p>
            {canWriteNote ? <NoteForm businessId={business.id} /> : null}
            {notes.length ? (
              <ul className="pa-note-list" style={{ marginTop: 14 }}>
                {notes.map((note) => (
                  <li className="pa-note" key={note.id}>
                    <p>{note.body}</p>
                    <time>{formatAdminDateTime(note.createdAt)}</time> ·{" "}
                    {note.author ? `${note.author.name} (${note.author.role})` : "Unknown admin"}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pa-muted" style={{ marginTop: 12 }}>
                No internal notes yet.
              </p>
            )}
          </div>

          <div className="pa-card">
            <h2>Support access requests</h2>
            <p className="pa-card-sub">
              Request tracking only. Approval records a decision and grants no tenant data access.
            </p>
            {canWriteSupport ? <SupportRequestForm businessId={business.id} /> : null}
            {support.rows.length ? (
              <ul className="pa-note-list" style={{ marginTop: 14 }}>
                {support.rows.map((request) => (
                  <li className="pa-note" key={request.id}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      <span className={`pa-badge pa-badge-${statusTone(request.status)}`}>
                        {request.status}
                      </span>
                      <strong>Scope: {request.scope}</strong>
                    </div>
                    <p style={{ marginTop: 6 }}>{request.reason}</p>
                    <time>
                      {formatAdminDateTime(request.createdAt)} · {request.requestedBy.name}
                      {request.reference ? ` · Ref ${request.reference}` : ""}
                      {request.requestedExpiresAt
                        ? ` · Requested expiry ${formatAdminDate(request.requestedExpiresAt)}`
                        : ""}
                    </time>
                    {request.reviewNote ? <p>Review: {request.reviewNote}</p> : null}
                    {canApproveSupport && request.status === "REQUESTED" ? (
                      <div style={{ marginTop: 8 }}>
                        <SupportReviewForm requestId={request.id} currentStatus={request.status} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pa-muted" style={{ marginTop: 12 }}>
                No support requests recorded.
              </p>
            )}
          </div>
        </div>
      ) : null}

      {canReadAudit ? (
        <div className="pa-card">
          <h2>Admin activity for this business</h2>
          <p className="pa-card-sub">Audit events targeting this tenant ID.</p>
          {audit.length ? (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.map((row) => (
                    <tr key={row.id}>
                      <td>{formatAdminDateTime(row.createdAt)}</td>
                      <td>{row.actorEmail ?? "—"}</td>
                      <td className="pa-mono">{row.action}</td>
                      <td>{row.reason ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pa-muted">No admin audit events for this business.</p>
          )}
        </div>
      ) : null}
    </>
  );
}
