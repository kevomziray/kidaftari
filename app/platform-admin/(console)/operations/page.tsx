import type { Metadata } from "next";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { getSystemHealth } from "@/lib/admin/data";
import { formatAdminDateTime, statusTone } from "@/lib/admin/format";

export const metadata: Metadata = { title: "System health" };

export default async function PlatformAdminOperationsPage() {
  const gate = await requireAdminPage("health:read");
  if (!gate.allowed) return <AdminForbidden section="system health" />;
  const health = await getSystemHealth();
  const worker = health.worker;
  const stale = worker ? Date.now() - worker.lastRunAt.getTime() > 20 * 60 * 1000 : true;
  const queuedMessages = (health.sms.QUEUED ?? 0) + (health.sms.PROCESSING ?? 0);
  const pendingReminders = health.reminders.PENDING ?? 0;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>System health</h1>
          <p>
            Existing scheduler heartbeat and message/reminder/payment status counts. There are no
            retry, requeue, delete or provider controls here.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-4">
        <div className="pa-stat">
          <span>Scheduler heartbeat</span>
          <strong>
            <span
              className={`pa-badge pa-badge-${stale ? "bad" : statusTone(worker?.status ?? "")}`}
            >
              {worker ? (stale ? "stale" : worker.status) : "none"}
            </span>
          </strong>
          <small>{formatAdminDateTime(worker?.lastRunAt ?? null)}</small>
        </div>
        <div className="pa-stat">
          <span>SMS queue depth</span>
          <strong>{queuedMessages}</strong>
          <small>Queued or processing messages</small>
        </div>
        <div className="pa-stat">
          <span>Pending reminders</span>
          <strong>{pendingReminders}</strong>
          <small>Reminder rows awaiting processing</small>
        </div>
        <div className="pa-stat">
          <span>Failures last 24h</span>
          <strong>{health.smsFailedLast24h + health.billingFailedLast24h}</strong>
          <small>
            {health.smsFailedLast24h} SMS · {health.billingFailedLast24h} payments
          </small>
        </div>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Reminder status counts</h2>
          <div className="pa-table-wrap" style={{ marginTop: 12 }}>
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Reminders</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(health.reminders).map(([status, count]) => (
                  <tr key={status}>
                    <td>{status}</td>
                    <td>{count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="pa-card">
          <h2>SMS status counts</h2>
          <div className="pa-table-wrap" style={{ marginTop: 12 }}>
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Messages</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(health.sms).map(([status, count]) => (
                  <tr key={status}>
                    <td>{status}</td>
                    <td>{count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="pa-card">
        <h2>Billing status counts</h2>
        <div className="pa-table-wrap">
          <table className="pa-table">
            <thead>
              <tr>
                <th>Status</th>
                <th>Payments</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(health.billing).map(([status, count]) => (
                <tr key={status}>
                  <td>{status}</td>
                  <td>{count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="pa-card">
        <h2>Monitoring limits</h2>
        <ul className="pa-gaps">
          {health.dataGaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
