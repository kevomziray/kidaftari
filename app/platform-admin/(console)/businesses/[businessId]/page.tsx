import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import {
  NoteForm,
  StepUpForm,
  SupportRequestForm,
  SupportReviewForm,
} from "@/components/platform-admin/admin-forms";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import {
  firstParam,
  getBusinessAuditLog,
  getBusinessDetail,
  listBusinessNotes,
  listSupportRequests,
} from "@/lib/admin/data";
import { listBusinessStaff } from "@/lib/admin/operations-data";
import { formatAdminDate, formatAdminDateTime, planLabel, statusTone } from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";
import {
  addSmsCreditsAction,
  setBusinessAccessAction,
  setBusinessPlanAction,
} from "@/app/platform-admin/operations-actions";

export const metadata: Metadata = { title: "Business" };

export default async function PlatformAdminBusinessPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId } = await params;
  const query = await searchParams;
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
  const canManageBusiness = hasAdminPermission(actor.role, "businesses:manage");
  const canManageSms = hasAdminPermission(actor.role, "sms:manage");
  const stepUp = await hasRecentAdminStepUp(actor);

  const [notes, support, audit, staff] = await Promise.all([
    canReadSupport ? listBusinessNotes(businessId) : Promise.resolve([]),
    canReadSupport
      ? listSupportRequests({ businessId, page: 1 })
      : Promise.resolve({ rows: [], total: 0, page: 1, totalPages: 1 }),
    canReadAudit ? getBusinessAuditLog(businessId) : Promise.resolve([]),
    listBusinessStaff(businessId),
  ]);

  const op = firstParam(query.op);
  const error = firstParam(query.error);
  const successMessages: Record<string, string> = {
    planUpdated: "Plan updated.",
    creditsAdded: "SMS credits added.",
    suspended: "Business suspended; all tenant sessions were signed out.",
    restored: "Business access restored.",
  };
  const errorMessages: Record<string, string> = {
    stepup: "Confirm your admin password below to unlock changes before trying again.",
    permission: "Your role does not have permission for that action.",
    plan: "Unknown plan.",
    credits: "Enter a whole number of credits between 1 and 10,000.",
    missing: "That record was not found.",
    failed: "The action could not be completed. Try again.",
  };
  const flash = error ? errorMessages[error] : op ? successMessages[op] : null;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <p className="eyebrow">
            <Link href="/platform-admin/businesses">← Businesses</Link>
          </p>
          <h1>{business.businessName}</h1>
          <p>
            Safe metadata, aggregate usage, and operational controls. Changes are audited. Customer
            records, debts, payment histories and SMS bodies remain hidden from this page.
          </p>
        </div>
        <span className={`pa-badge pa-badge-${business.active ? "good" : "bad"}`}>
          {business.active ? "active" : "inactive"}
        </span>
      </div>

      {flash ? (
        <p
          className={`pa-message ${error ? "pa-message-error" : "pa-message-success"}`}
          role={error ? "alert" : "status"}
        >
          {flash}
        </p>
      ) : null}

      {canManageBusiness || canManageSms ? (
        <div className="pa-card">
          <h2>Manage business</h2>
          <p className="pa-card-sub">
            Plan, access and SMS credit changes are sensitive. Confirm your password to unlock
            changes for 10 minutes. Every change is written to the admin audit log.
          </p>
          {!stepUp ? (
            <StepUpForm />
          ) : (
            <div className="pa-grid" style={{ gap: 12 }}>
              {canManageBusiness ? (
                <>
                  <form action={setBusinessPlanAction} className="pa-form-inline">
                    <input type="hidden" name="businessId" value={business.id} />
                    <label className="pa-field">
                      <span>Plan</span>
                      <select name="plan" defaultValue={business.plan}>
                        {["FREE", "STARTER", "PRO", "ENTERPRISE"].map((plan) => (
                          <option value={plan} key={plan}>
                            {planLabel(plan)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button type="submit" className="pa-btn pa-btn-secondary">
                      Set plan
                    </button>
                  </form>
                  <form action={setBusinessAccessAction}>
                    <input type="hidden" name="businessId" value={business.id} />
                    <input type="hidden" name="active" value={business.active ? "false" : "true"} />
                    <button
                      type="submit"
                      className={
                        business.active ? "pa-btn pa-btn-danger" : "pa-btn pa-btn-secondary"
                      }
                    >
                      {business.active ? "Suspend access (signs out all users)" : "Restore access"}
                    </button>
                  </form>
                </>
              ) : null}
              {canManageSms ? (
                <form action={addSmsCreditsAction} className="pa-form-inline">
                  <input type="hidden" name="businessId" value={business.id} />
                  <label className="pa-field">
                    <span>SMS credits to add</span>
                    <input type="number" name="credits" min={1} max={10000} required />
                  </label>
                  <button type="submit" className="pa-btn pa-btn-secondary">
                    Add credits
                  </button>
                </form>
              ) : null}
            </div>
          )}
        </div>
      ) : null}

      <div className="pa-card">
        <h2>Users on this business</h2>
        <p className="pa-card-sub">
          Owner and staff contact records, for support. No tenant customer or debt data is shown.
        </p>
        <div className="pa-table-wrap">
          <table className="pa-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Status</th>
                <th>Last sign-in</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((member) => (
                <tr key={member.id}>
                  <td>{member.name}</td>
                  <td>{member.role}</td>
                  <td>{member.phone ?? "—"}</td>
                  <td>{member.email ?? "—"}</td>
                  <td>
                    <span className={`pa-badge pa-badge-${member.active ? "good" : "bad"}`}>
                      {member.active ? "active" : "inactive"}
                    </span>
                  </td>
                  <td>{formatAdminDateTime(member.lastLoginAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!staff.length ? <p className="pa-muted">No users recorded.</p> : null}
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
