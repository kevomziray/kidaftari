import type { Metadata } from "next";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { getAdminInsights } from "@/lib/admin/operations-data";
import { formatAdminDateTime } from "@/lib/admin/format";

export const metadata: Metadata = { title: "Funnel" };

const STEPS = [
  ["signup", "Signed up"],
  ["customer_limit_hit", "Hit the free limit"],
  ["plans_viewed", "Opened billing"],
  ["payment_started", "Started a payment"],
  ["payment_confirmed", "Paid"],
] as const;

function rate(part: number, whole: number) {
  if (!whole) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}

export default async function PlatformAdminInsightsPage() {
  const gate = await requireAdminPage("analytics:read");
  if (!gate.allowed) return <AdminForbidden section="the funnel" />;
  const { counts, recent, since } = await getAdminInsights();
  const signups = counts.signup ?? 0;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Funnel</h1>
          <p>
            Last 30 days since {formatAdminDateTime(since)}. Counts are events, not unique shops, so
            treat them as trends. No customer, debt or SMS content is recorded here.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-4">
        {STEPS.map(([event, label]) => (
          <div className="pa-stat" key={event}>
            <span>{label}</span>
            <strong>{counts[event] ?? 0}</strong>
            <small>
              {event === "signup"
                ? "new businesses"
                : `${rate(counts[event] ?? 0, signups)} of signups`}
            </small>
          </div>
        ))}
      </div>

      <div className="pa-card">
        <h2>Recent events</h2>
        <p className="pa-card-sub">
          Latest 20 product events. Business identifiers are shown truncated.
        </p>
        {recent.length ? (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Event</th>
                  <th>Business</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((event) => (
                  <tr key={event.id}>
                    <td>{formatAdminDateTime(event.createdAt)}</td>
                    <td className="pa-mono">{event.event}</td>
                    <td className="pa-mono">{event.businessId?.slice(0, 8) ?? "—"}</td>
                    <td className="pa-muted">
                      {event.metadata ? JSON.stringify(event.metadata).slice(0, 80) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pa-empty">No events recorded yet.</p>
        )}
      </div>
    </>
  );
}
