import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { requireAdminPage } from "@/lib/admin/auth";
import { getPlanOverview } from "@/lib/admin/data";
import { formatAdminDate, formatTzs, planLabel } from "@/lib/admin/format";

export const metadata: Metadata = { title: "Plans & subscriptions" };

export default async function PlatformAdminPlansPage() {
  const gate = await requireAdminPage("plans:read");
  if (!gate.allowed) return <AdminForbidden section="plans and subscriptions" />;
  const overview = await getPlanOverview();

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Plans &amp; subscriptions</h1>
          <p>
            Current plan catalog and business subscriptions. Plan definitions, prices, limits, SMS
            allowances and billing terms are not editable here. Assign a plan from a business page
            with password step-up.
          </p>
        </div>
      </div>

      <div className="pa-grid pa-grid-4">
        {overview.plans.map((plan) => (
          <div className="pa-card" key={plan.id}>
            <h2>{plan.name}</h2>
            <p className="pa-card-sub">{plan.summary}</p>
            <dl className="pa-details">
              <dt>Monthly</dt>
              <dd>{plan.priceTzs === 0 ? "Free" : formatTzs(plan.priceTzs)}</dd>
              <dt>Annual</dt>
              <dd>{plan.priceAnnualTzs === 0 ? "—" : formatTzs(plan.priceAnnualTzs)}</dd>
              <dt>Customers</dt>
              <dd>{plan.customerLimit === null ? "Unlimited" : plan.customerLimit}</dd>
              <dt>Users</dt>
              <dd>{plan.staffLimit}</dd>
              <dt>SMS / month</dt>
              <dd>{plan.smsIncluded}</dd>
              <dt>Businesses</dt>
              <dd>{plan.businesses}</dd>
            </dl>
          </div>
        ))}
      </div>

      <div className="pa-card">
        <h2>Upcoming renewals</h2>
        <p className="pa-card-sub">
          Paid businesses with a future renewal date. This view cannot renew, upgrade, downgrade or
          assign a plan.
        </p>
        {overview.renewals.length ? (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Business</th>
                  <th>Plan</th>
                  <th>Renewal</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {overview.renewals.map((business) => (
                  <tr key={business.id}>
                    <td>
                      <Link href={`/platform-admin/businesses/${business.id}`}>
                        {business.businessName}
                      </Link>
                    </td>
                    <td>{planLabel(business.plan)}</td>
                    <td>{formatAdminDate(business.planRenewsAt)}</td>
                    <td>
                      <span className={`pa-badge pa-badge-${business.active ? "good" : "bad"}`}>
                        {business.active ? "active" : "inactive"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pa-empty">No upcoming paid renewals recorded.</p>
        )}
      </div>

      <div className="pa-card">
        <h2>Subscription controls</h2>
        <ul className="pa-gaps">
          <li>
            Plan assignment (Free, Starter, Pro, Enterprise) is available from each business page,
            with step-up and an audit event. Renewals, grace periods and other entitlement changes
            are not editable here.
          </li>
          <li>
            Upgrade/downgrade history is not a queryable core event stream, so it cannot be shown
            accurately.
          </li>
          <li>
            Annual vs monthly billing cycle is not stored on the business record; renewal dates are
            shown as recorded.
          </li>
        </ul>
      </div>
    </>
  );
}
