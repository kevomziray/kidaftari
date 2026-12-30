import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { getAdminAuditLog, getAdminOverview } from "@/lib/admin/data";
import {
  formatAdminDateTime,
  formatPercent,
  formatTzs,
  planLabel,
  statusTone,
} from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";

export const metadata: Metadata = { title: "Overview" };

export default async function PlatformAdminOverviewPage() {
  const gate = await requireAdminPage("overview:read");
  if (!gate.allowed) return <AdminForbidden section="the overview" />;

  const canReadAudit = hasAdminPermission(gate.actor.role, "audit:read");
  const [overview, audit] = await Promise.all([
    getAdminOverview(),
    canReadAudit ? getAdminAuditLog({ action: "", page: 1 }) : Promise.resolve(null),
  ]);
  const worker = overview.worker;
  const stale = worker ? Date.now() - worker.lastRunAt.getTime() > 20 * 60 * 1000 : true;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Platform overview</h1>
          <p>
            Aggregated view of KREDOO operations. No customer, debt, payment-history or SMS-body
            records are shown here; operational actions live in their own sections.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-4">
        <div className="pa-stat">
          <span>Registered businesses</span>
          <strong>{overview.businesses.total}</strong>
          <small>{overview.businesses.newLast30Days} new in the last 30 days</small>
        </div>
        <div className="pa-stat">
          <span>Activated businesses</span>
          <strong>{overview.businesses.activated}</strong>
          <small>Onboarding completed</small>
        </div>
        <div className="pa-stat">
          <span>On a paid plan</span>
          <strong>{overview.businesses.onPaidPlan}</strong>
          <small>
            {overview.businesses.paidConversionRate === null
              ? "Conversion not available"
              : `${formatPercent(overview.businesses.onPaidPlan, overview.businesses.total)} of businesses`}
          </small>
        </div>
        <div className="pa-stat">
          <span>Inactive businesses</span>
          <strong>{overview.inactiveBusinesses}</strong>
          <small>Suspended / inactive flag</small>
        </div>
      </div>

      <div className="pa-card">
        <h2>Plan distribution</h2>
        <div className="pa-grid pa-grid-4" style={{ marginTop: 12 }}>
          {overview.plans.map((row) => (
            <div className="pa-stat" key={row.plan}>
              <span>{planLabel(row.plan)}</span>
              <strong>{row.count}</strong>
            </div>
          ))}
        </div>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Revenue</h2>
          <dl className="pa-details">
            <dt>Collected payments</dt>
            <dd>{formatTzs(overview.revenue.collectedAllTimeTzs)}</dd>
            <dt>Collected last 30 days</dt>
            <dd>{formatTzs(overview.revenue.collectedLast30DaysTzs)}</dd>
            <dt>Pending payment attempts</dt>
            <dd>
              {formatTzs(overview.revenue.pendingAttemptsTzs)} (
              {overview.revenue.pendingAttemptsCount})
            </dd>
            <dt>Failed payment attempts</dt>
            <dd>
              {formatTzs(overview.revenue.failedAttemptsTzs)} (
              {overview.revenue.failedAttemptsCount})
            </dd>
            <dt>Estimated MRR</dt>
            <dd>{formatTzs(overview.revenue.estimatedMrrTzs)}</dd>
            <dt>Estimated ARR</dt>
            <dd>{formatTzs(overview.revenue.estimatedArrTzs)}</dd>
          </dl>
          <p className="pa-card-sub" style={{ marginTop: 12 }}>
            MRR is an estimate from active paid plans using monthly list prices. Annual terms are
            inferred from a renewal date more than 45 days away because the business record does not
            store a billing cycle. Pending attempts are not invoices — no invoice ledger exists.
          </p>
        </div>

        <div className="pa-card">
          <h2>SMS operations</h2>
          <dl className="pa-details">
            <dt>Messages recorded</dt>
            <dd>{overview.sms.total}</dd>
            <dt>Delivered / sent / failed</dt>
            <dd>
              {overview.sms.delivered} / {overview.sms.sent} / {overview.sms.failed}
            </dd>
            <dt>Queued or processing</dt>
            <dd>{overview.sms.queued}</dd>
            <dt>Delivery rate</dt>
            <dd>
              {overview.sms.deliveryRate === null
                ? "—"
                : `${(overview.sms.deliveryRate * 100).toFixed(1)}%`}
            </dd>
            <dt>Provider cost recorded</dt>
            <dd>{formatTzs(overview.sms.providerCostTzs)}</dd>
            <dt>Credits remaining</dt>
            <dd>{overview.sms.creditsRemaining}</dd>
          </dl>
          <p className="pa-card-sub" style={{ marginTop: 12 }}>
            Delivery rate is delivered ÷ (delivered + sent + failed). Credits remaining is the sum
            of each business&apos;s prepaid SMS wallet; this is a read model, not a second ledger.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Reminders and risk</h2>
          <dl className="pa-details">
            <dt>Reminder status</dt>
            <dd>
              {overview.reminders.pending} pending · {overview.reminders.sent} sent ·{" "}
              {overview.reminders.failed} failed · {overview.reminders.cancelled} cancelled
            </dd>
            <dt>Scheduler heartbeat</dt>
            <dd>
              {worker ? (
                <>
                  <span
                    className={`pa-badge pa-badge-${stale ? "bad" : statusTone(worker.status)}`}
                  >
                    {stale ? "stale" : worker.status}
                  </span>{" "}
                  Last run {formatAdminDateTime(worker.lastRunAt)}
                </>
              ) : (
                "No heartbeat recorded"
              )}
            </dd>
            <dt>Active tenant sessions</dt>
            <dd>{overview.activeTenantSessions}</dd>
          </dl>
          <h3 style={{ marginTop: 16 }}>Businesses approaching customer limits</h3>
          {overview.alerts.nearLimit.length ? (
            <div className="pa-table-wrap">
              <table className="pa-table">
                <thead>
                  <tr>
                    <th>Business</th>
                    <th>Plan</th>
                    <th>Customers</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.alerts.nearLimit.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href={`/platform-admin/businesses/${row.id}`}>
                          {row.businessName}
                        </Link>
                      </td>
                      <td>{planLabel(row.plan)}</td>
                      <td>
                        {row.customers} / {row.limit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="pa-muted">No active Starter/Pro businesses are at 80% of the limit.</p>
          )}
        </div>

        <div className="pa-card">
          <h2>Data not available</h2>
          <p className="pa-card-sub">
            These metrics cannot be computed accurately from current core records, so they are
            omitted rather than estimated:
          </p>
          <ul className="pa-gaps">
            {overview.dataGaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </div>
      </div>

      {audit ? (
        <div className="pa-card">
          <h2>Recent admin activity</h2>
          <p className="pa-card-sub">Latest events from the append-only admin audit log.</p>
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Actor</th>
                  <th>Action</th>
                  <th>Target</th>
                </tr>
              </thead>
              <tbody>
                {audit.rows.slice(0, 8).map((row) => (
                  <tr key={row.id}>
                    <td>{formatAdminDateTime(row.createdAt)}</td>
                    <td>{row.actorEmail ?? "—"}</td>
                    <td className="pa-mono">{row.action}</td>
                    <td>{row.targetType ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ marginTop: 12 }}>
            <Link href="/platform-admin/audit">Open audit log</Link>
          </p>
        </div>
      ) : null}
    </>
  );
}
