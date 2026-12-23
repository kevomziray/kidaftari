import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { getSmsOverview } from "@/lib/admin/data";
import { formatTzs, planLabel } from "@/lib/admin/format";

export const metadata: Metadata = { title: "SMS operations" };

export default async function PlatformAdminSmsPage() {
  const gate = await requireAdminPage("sms:read");
  if (!gate.allowed) return <AdminForbidden section="SMS operations" />;
  const overview = await getSmsOverview();

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>SMS operations</h1>
          <p>
            Read-only aggregates from existing message, billing and wallet records. No message
            bodies, customer numbers or SMS credit mutations are available here.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-4">
        <div className="pa-stat">
          <span>Messages recorded</span>
          <strong>
            {Object.values(overview.statusCounts).reduce((sum, count) => sum + count, 0)}
          </strong>
          <small>All message types</small>
        </div>
        <div className="pa-stat">
          <span>Delivery rate</span>
          <strong>
            {overview.deliveryRate === null ? "—" : `${(overview.deliveryRate * 100).toFixed(1)}%`}
          </strong>
          <small>Delivered ÷ terminal statuses</small>
        </div>
        <div className="pa-stat">
          <span>Provider cost</span>
          <strong>{formatTzs(overview.providerCostTzs)}</strong>
          <small>Sum of recorded message costs</small>
        </div>
        <div className="pa-stat">
          <span>Credits remaining</span>
          <strong>{overview.creditsRemaining}</strong>
          <small>Sum of business SMS wallets</small>
        </div>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Message status</h2>
          <div className="pa-table-wrap" style={{ marginTop: 12 }}>
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Status</th>
                  <th>Messages</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(overview.statusCounts).map(([status, count]) => (
                  <tr key={status}>
                    <td>{status}</td>
                    <td>{count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pa-card-sub" style={{ marginTop: 10 }}>
            {overview.queued} message(s) are queued or processing. {overview.failedLast24h} failed
            in the last 24 hours; {overview.failedLast7d} in the last 7 days. Average attempts per
            message: {overview.averageAttempts.toFixed(2)}.
          </p>
        </div>

        <div className="pa-card">
          <h2>Providers</h2>
          <div className="pa-table-wrap" style={{ marginTop: 12 }}>
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Provider</th>
                  <th>Messages</th>
                  <th>Reported cost</th>
                </tr>
              </thead>
              <tbody>
                {overview.providerCounts.map((provider) => (
                  <tr key={provider.provider}>
                    <td>{provider.provider}</td>
                    <td>{provider.count}</td>
                    <td>{formatTzs(provider.costTzs)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pa-card-sub" style={{ marginTop: 10 }}>
            Providers are listed from message records. No provider credentials, routes or settings
            are shown or editable.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-2">
        <div className="pa-card">
          <h2>Message types</h2>
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Messages</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(overview.typeCounts).map(([type, count]) => (
                  <tr key={type}>
                    <td>{type}</td>
                    <td>{count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="pa-card">
          <h2>Purchased SMS credits</h2>
          <dl className="pa-details">
            <dt>Paid top-up credits</dt>
            <dd>{overview.purchasedCredits}</dd>
            <dt>Top-up revenue collected</dt>
            <dd>{formatTzs(overview.topupRevenueTzs)}</dd>
          </dl>
          <p className="pa-card-sub" style={{ marginTop: 12 }}>
            Read model only. SMS credits, routing, sender IDs, provider settings and test sends
            cannot be changed from this console.
          </p>
        </div>
      </div>

      <div className="pa-card">
        <h2>Businesses with the most remaining credits</h2>
        <p className="pa-card-sub">
          Tenant allowance visibility without exposing any message content or customer data.
        </p>
        <div className="pa-table-wrap">
          <table className="pa-table">
            <thead>
              <tr>
                <th>Business</th>
                <th>Plan</th>
                <th>Remaining credits</th>
                <th>Purchased top-up credits</th>
              </tr>
            </thead>
            <tbody>
              {overview.topBusinesses.map((business) => (
                <tr key={business.id}>
                  <td>
                    <Link href={`/platform-admin/businesses/${business.id}`}>
                      {business.businessName}
                    </Link>
                  </td>
                  <td>{planLabel(business.plan)}</td>
                  <td>{business.smsCredits}</td>
                  <td>{business.purchasedCredits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="pa-card">
        <h2>Data not available</h2>
        <ul className="pa-gaps">
          {overview.dataGaps.map((gap) => (
            <li key={gap}>{gap}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
