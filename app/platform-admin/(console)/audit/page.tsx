import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { firstParam, getAdminAuditLog } from "@/lib/admin/data";
import { formatAdminDateTime } from "@/lib/admin/format";
import { listLegacyPlatformAudit } from "@/lib/admin/operations-data";

export const metadata: Metadata = { title: "Audit" };

function auditHref(action: string, page: number) {
  const params = new URLSearchParams();
  if (action) params.set("action", action);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/platform-admin/audit${query ? `?${query}` : ""}`;
}

export default async function PlatformAdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("audit:read");
  if (!gate.allowed) return <AdminForbidden section="the audit log" />;
  const params = await searchParams;
  const action = (firstParam(params.action) ?? "").trim().slice(0, 80);
  const pageNumber = Number(firstParam(params.page));
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 ? pageNumber : 1;
  const [audit, legacy] = await Promise.all([
    getAdminAuditLog({ action, page }),
    listLegacyPlatformAudit(),
  ]);

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Admin audit</h1>
          <p>
            Append-only record of admin sign-in, denied access, notes, support requests, saved
            views, role changes and session revocations. Secrets and debtor details are never
            recorded.
          </p>
        </div>
      </div>

      <form className="pa-filters" method="get">
        <label className="pa-field" style={{ flex: "1 1 240px" }}>
          <span>Action contains</span>
          <input name="action" defaultValue={action} placeholder="e.g. SUPPORT or ADMIN_ROLE" />
        </label>
        <button type="submit" className="pa-btn pa-btn-primary">
          Filter
        </button>
        <Link href="/platform-admin/audit" className="pa-btn pa-btn-secondary">
          Reset
        </Link>
      </form>

      <div className="pa-card">
        <h2>{audit.total} audit events</h2>
        <p className="pa-card-sub">
          Database triggers reject UPDATE, DELETE and TRUNCATE on admin_audit_logs. Corrections must
          be new compensating events.
        </p>
        {audit.rows.length ? (
          <>
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>When</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Target</th>
                    <th>Reason / reference</th>
                    <th>Request</th>
                    <th>Snapshots</th>
                  </tr>
                </thead>
                <tbody>
                  {audit.rows.map((row) => (
                    <tr key={row.id}>
                      <td>{formatAdminDateTime(row.createdAt)}</td>
                      <td>
                        {row.actorEmail ?? "—"}
                        {row.actorRole ? (
                          <div className="pa-muted" style={{ fontSize: 11 }}>
                            {row.actorRole}
                          </div>
                        ) : null}
                      </td>
                      <td className="pa-mono">{row.action}</td>
                      <td>
                        {row.targetType ?? "—"}
                        {row.targetId ? (
                          <div className="pa-mono pa-muted" title={row.targetId}>
                            {row.targetId}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {row.reason ?? "—"}
                        {row.reference ? (
                          <div className="pa-muted" style={{ fontSize: 11 }}>
                            Ref {row.reference}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {row.ipAddress ?? "—"}
                        {row.userAgent ? (
                          <div className="pa-muted" style={{ fontSize: 11 }} title={row.userAgent}>
                            {row.userAgent.slice(0, 60)}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        {row.before || row.after ? (
                          <details>
                            <summary>View</summary>
                            <pre className="pa-mono" style={{ whiteSpace: "pre-wrap" }}>
                              {JSON.stringify({ before: row.before, after: row.after }, null, 2)}
                            </pre>
                          </details>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pa-pagination">
              <span>
                Page {audit.page} of {audit.totalPages}
              </span>
              <div>
                {audit.page > 1 ? (
                  <Link
                    className="pa-btn pa-btn-secondary"
                    href={auditHref(action, audit.page - 1)}
                  >
                    Previous
                  </Link>
                ) : null}
                {audit.page < audit.totalPages ? (
                  <Link
                    className="pa-btn pa-btn-secondary"
                    href={auditHref(action, audit.page + 1)}
                  >
                    Next
                  </Link>
                ) : null}
              </div>
            </div>
          </>
        ) : (
          <p className="pa-empty">No audit events match this filter.</p>
        )}
      </div>

      <div className="pa-card">
        <h2>Legacy admin history</h2>
        <p className="pa-card-sub">
          Historical events from the retired /admin console, kept read-only for continuity. New
          changes are recorded in the audit table above.
        </p>
        {legacy.length ? (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Admin</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {legacy.map((row) => (
                  <tr key={row.id}>
                    <td>{formatAdminDateTime(row.createdAt)}</td>
                    <td>{row.admin?.email ?? "—"}</td>
                    <td className="pa-mono">{row.action}</td>
                    <td>{row.entityType}</td>
                    <td>{row.description ?? row.entityId ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pa-muted">No legacy admin events.</p>
        )}
      </div>
    </>
  );
}
