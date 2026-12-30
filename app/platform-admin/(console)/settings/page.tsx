import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import {
  AdminActiveForm,
  AdminCreateForm,
  AdminRoleForm,
  ChangePasswordForm,
  DeleteSavedViewForm,
  RevokeAdminSessionsForm,
  RevokeOwnSessionsForm,
  StepUpForm,
} from "@/components/platform-admin/admin-forms";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import {
  getAdminMfaStatus,
  listAdminAccounts,
  listOwnAdminSessions,
  listSavedViews,
} from "@/lib/admin/data";
import { formatAdminDateTime } from "@/lib/admin/format";
import {
  ADMIN_ROLE_IDS,
  ADMIN_ROLE_LABELS,
  hasAdminPermission,
  permissionsForRole,
} from "@/lib/admin/roles";

export const metadata: Metadata = { title: "Admin settings" };

function savedViewHref(query: unknown) {
  if (!query || typeof query !== "object") return "/platform-admin/businesses";
  const stored = query as Record<string, unknown>;
  const params = new URLSearchParams();
  if (typeof stored.q === "string" && stored.q) params.set("q", stored.q);
  if (
    typeof stored.plan === "string" &&
    ["FREE", "STARTER", "PRO", "ENTERPRISE"].includes(stored.plan)
  ) {
    params.set("plan", stored.plan);
  }
  if (stored.status === "active" || stored.status === "inactive") {
    params.set("status", stored.status);
  }
  if (typeof stored.location === "string" && stored.location) {
    params.set("location", stored.location);
  }
  const queryString = params.toString();
  return `/platform-admin/businesses${queryString ? `?${queryString}` : ""}`;
}

export default async function PlatformAdminSettingsPage() {
  const gate = await requireAdminPage("settings:read");
  if (!gate.allowed) return <AdminForbidden section="admin settings" />;
  const actor = gate.actor;
  const canReadAdmins = hasAdminPermission(actor.role, "admins:read");
  const canManageAdmins = hasAdminPermission(actor.role, "admins:manage");
  const canRevokeOwn = hasAdminPermission(actor.role, "settings:write");
  const canManageViews = hasAdminPermission(actor.role, "saved_views:write");
  const stepUp = await hasRecentAdminStepUp(actor);

  const [sessions, views, accounts, mfaStatus] = await Promise.all([
    listOwnAdminSessions(actor.id),
    listSavedViews(actor.id),
    canReadAdmins ? listAdminAccounts() : Promise.resolve([]),
    getAdminMfaStatus(actor.id),
  ]);

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Admin settings</h1>
          <p>
            Settings owned by the admin subsystem only. Tenant settings, pricing, tax, compliance,
            SMS provider credentials and core feature flags are not managed here.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Your admin account</h2>
          <dl className="pa-details">
            <dt>Name</dt>
            <dd>{actor.name}</dd>
            <dt>Email</dt>
            <dd>{actor.email}</dd>
            <dt>Role</dt>
            <dd>{ADMIN_ROLE_LABELS[actor.role as keyof typeof ADMIN_ROLE_LABELS] ?? actor.role}</dd>
            <dt>Console timezone</dt>
            <dd>Africa/Dar_es_Salaam (stored in UTC)</dd>
            <dt>MFA status</dt>
            <dd>
              {mfaStatus.mfaEnabled ? (
                <>
                  <span className="pa-badge pa-badge-good">enabled</span> ·{" "}
                  {mfaStatus.unusedRecoveryCodes} recovery code(s) unused
                </>
              ) : (
                <span className="pa-badge pa-badge-warn">not enabled</span>
              )}{" "}
              · <Link href="/platform-admin/settings/mfa">Manage MFA</Link>
            </dd>
          </dl>
          <h3 style={{ marginTop: 16 }}>Change password</h3>
          <ChangePasswordForm />
        </div>

        <div className="pa-card">
          <h2>Your active sessions</h2>
          <p className="pa-card-sub">
            Admin sessions are separate from shop sessions and expire after 8 hours.
          </p>
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Started</th>
                  <th>Last seen</th>
                  <th>Expires</th>
                  <th>IP / device</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      {formatAdminDateTime(session.createdAt)}
                      {session.id === actor.sessionId ? (
                        <>
                          {" "}
                          <span className="pa-badge pa-badge-good">current</span>
                        </>
                      ) : null}
                    </td>
                    <td>{formatAdminDateTime(session.lastSeenAt)}</td>
                    <td>{formatAdminDateTime(session.expiresAt)}</td>
                    <td>
                      {session.ipAddress ?? "—"}
                      {session.userAgent ? (
                        <div className="pa-muted" style={{ fontSize: 11 }}>
                          {session.userAgent.slice(0, 80)}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canRevokeOwn ? (
            <div style={{ marginTop: 12 }}>
              <RevokeOwnSessionsForm />
            </div>
          ) : null}
        </div>
      </div>

      <div className="pa-card" id="unlock-core-changes">
        <h2>Unlock core changes</h2>
        <p className="pa-card-sub">
          Sensitive operations (plan and access changes, SMS credits, payment actions, catalogue,
          email, payment gateway and referral reversals) require a recent password confirmation.
        </p>
        {stepUp ? (
          <p className="pa-message pa-message-success" role="status">
            Changes are unlocked for this session for 10 minutes.
          </p>
        ) : (
          <StepUpForm />
        )}
      </div>

      <div className="pa-card">
        <h2>Your saved views</h2>
        <p className="pa-card-sub">Private directory filters saved to your admin account.</p>
        {views.length ? (
          <ul className="pa-note-list">
            {views.map((view) => (
              <li className="pa-note" key={view.id}>
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                  <Link href={savedViewHref(view.query)}>{view.name}</Link>
                  {canManageViews ? <DeleteSavedViewForm viewId={view.id} /> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="pa-muted">
            No saved views yet. Save one from the{" "}
            <Link href="/platform-admin/businesses">business directory</Link>.
          </p>
        )}
      </div>

      {canReadAdmins ? (
        <div className="pa-card">
          <h2>Administrators</h2>
          <p className="pa-card-sub">
            Role changes, activation changes and session revocations require password step-up and
            append an audit event.
          </p>
          {canManageAdmins ? (
            <>
              <h3 style={{ marginTop: 4 }}>Add administrator</h3>
              {stepUp ? (
                <AdminCreateForm />
              ) : (
                <p className="pa-muted">
                  <a href="#unlock-core-changes">Unlock changes above</a> to add a new
                  administrator.
                </p>
              )}
              <hr style={{ border: 0, borderTop: "1px solid #dce7ea", margin: "18px 0" }} />
            </>
          ) : null}
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Administrator</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last sign-in</th>
                  <th>Sessions (total rows)</th>
                  {canManageAdmins ? <th>Manage</th> : null}
                </tr>
              </thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id}>
                    <td>
                      {account.name}
                      <div className="pa-muted" style={{ fontSize: 11 }}>
                        {account.email}
                        {account.phone ? ` · ${account.phone}` : ""}
                      </div>
                    </td>
                    <td>
                      {ADMIN_ROLE_LABELS[account.role as keyof typeof ADMIN_ROLE_LABELS] ??
                        account.role}
                    </td>
                    <td>
                      <span className={`pa-badge pa-badge-${account.active ? "good" : "bad"}`}>
                        {account.active ? "active" : "inactive"}
                      </span>
                    </td>
                    <td>{formatAdminDateTime(account.lastLoginAt)}</td>
                    <td>{account._count.sessions}</td>
                    {canManageAdmins ? (
                      <td>
                        {account.id === actor.id ? (
                          <span className="pa-muted">Your own account</span>
                        ) : (
                          <div className="pa-grid" style={{ gap: 8 }}>
                            <AdminRoleForm adminId={account.id} currentRole={account.role} />
                            <AdminActiveForm adminId={account.id} active={account.active} />
                            <RevokeAdminSessionsForm adminId={account.id} />
                          </div>
                        )}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      <div className="pa-card">
        <h2>Role permission matrix</h2>
        <p className="pa-card-sub">
          Permissions are enforced server-side in pages, server actions and admin API handlers.
        </p>
        <div className="pa-grid" style={{ gap: 12 }}>
          {ADMIN_ROLE_IDS.map((role) => (
            <details key={role}>
              <summary>
                <strong>{ADMIN_ROLE_LABELS[role]}</strong>{" "}
                <span className="pa-muted">({permissionsForRole(role).length} permissions)</span>
              </summary>
              <p className="pa-mono" style={{ whiteSpace: "pre-wrap", marginTop: 8 }}>
                {permissionsForRole(role).join(", ") || "none"}
              </p>
            </details>
          ))}
        </div>
      </div>

      <div className="pa-card">
        <h2>Not managed here</h2>
        <ul className="pa-gaps">
          <li>Tenant settings, tenant roles, tenant sessions and tenant passwords.</li>
          <li>
            Plan definitions/prices, tax, invoices, refunds, compliance and retention settings.
          </li>
          <li>SMS provider credentials, routing, feature flags and core content.</li>
          <li>Admin password recovery and self-registration are not implemented.</li>
        </ul>
      </div>
    </>
  );
}
