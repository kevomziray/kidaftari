import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/formatters";
import { funnelCounts } from "@/lib/analytics";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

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

export default async function InsightsPage() {
  const [counts, recent] = await Promise.all([
    funnelCounts(30),
    prisma.analyticsEvent.findMany({ orderBy: { createdAt: "desc" }, take: 20 }),
  ]);
  const signups = counts.signup ?? 0;

  return (
    <>
      <PageHeader
        title="Funnel"
        description="Last 30 days. Counts are events, not unique shops, so treat them as trends."
        actions={
          <Link className="btn-secondary" href="/admin">
            Overview
          </Link>
        }
      />
      <section className="report-grid">
        {STEPS.map(([event, label]) => (
          <article className="report-card" key={event}>
            <span>{label}</span>
            <strong>{counts[event] ?? 0}</strong>
            <small>
              {event === "signup"
                ? "new businesses"
                : `${rate(counts[event] ?? 0, signups)} of signups`}
            </small>
          </article>
        ))}
      </section>

      <Card>
        <div className="card-heading">
          <h2>Recent events</h2>
        </div>
        {recent.length ? (
          <div className="table-wrap">
            <table className="data-table">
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
                    <td>{formatDate(event.createdAt)}</td>
                    <td>{event.event}</td>
                    <td className="table-subtle">{event.businessId?.slice(0, 8) ?? "—"}</td>
                    <td className="table-subtle">
                      {event.metadata ? JSON.stringify(event.metadata).slice(0, 80) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="row-subtitle">No events recorded yet.</p>
        )}
      </Card>
    </>
  );
}
