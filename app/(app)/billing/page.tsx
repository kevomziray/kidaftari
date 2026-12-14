import Link from "next/link";
import { BillingActions } from "@/components/billing/billing-actions";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import {
  ensureMonthlyCredits,
  getBillingOverview,
  PLANS,
  staffAllowance,
  TOPUPS,
} from "@/lib/billing";
import { track } from "@/lib/analytics";
import { formatDate, formatTzs } from "@/lib/formatters";
import { getPaymentGateway, PROVIDER_LABELS } from "@/lib/payments/config";
import { requirePermission } from "@/lib/tenant";

const messages: Record<string, { tone: "success" | "info" | "warning"; text: string }> = {
  started: {
    tone: "success",
    text: "Payment started. Approve the prompt on your phone; the plan updates once it is confirmed.",
  },
  manual: {
    tone: "info",
    text: "Online payment is not configured yet. Your request is recorded — send the amount and an administrator will confirm it.",
  },
  error: { tone: "warning", text: "We could not start that payment. Please try again." },
  phone: {
    tone: "warning",
    text: "Enter the phone number that will approve the payment, then try again.",
  },
  plan: { tone: "warning", text: "Choose a paid plan to upgrade to." },
  topup: { tone: "warning", text: "Choose an SMS bundle." },
};

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requirePermission("manage_billing");
  await ensureMonthlyCredits(actor.business.id);
  const overview = await getBillingOverview(actor.business.id);
  const seats = await staffAllowance(actor.business.id, actor.business.plan);
  const gateway = await getPaymentGateway();
  const defaultPhone = actor.business.businessPhone ?? "";
  await track("plans_viewed", { businessId: actor.business.id, userId: actor.user.id });
  const params = await searchParams;
  const flashKey = Object.keys(messages).find((key) => params[key]);
  const flash = flashKey ? messages[flashKey] : null;
  const limit = overview.plan.customerLimit;

  return (
    <>
      <PageHeader
        title="Billing"
        description="Your plan, SMS credits and payment history."
        actions={
          <Link className="btn-secondary" href="/settings">
            Business settings
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}

      <section className="report-grid">
        <article className="report-card">
          <span>Current plan</span>
          <strong>{overview.plan.name}</strong>
          <small>
            {overview.plan.priceTzs ? `${formatTzs(overview.plan.priceTzs)} / month` : "No charge"}
          </small>
        </article>
        <article className="report-card">
          <span>Customers</span>
          <strong>
            {overview.customers}
            {limit === null ? "" : ` / ${limit}`}
          </strong>
          <small>{limit === null ? "Unlimited on this plan" : "Upgrade for more"}</small>
        </article>
        <article className="report-card">
          <span>Users</span>
          <strong>
            {seats.used} / {seats.limit}
          </strong>
          <small>Owner plus cashiers</small>
        </article>
        <article className="report-card">
          <span>SMS credits</span>
          <strong>{overview.business.smsCredits}</strong>
          <small>One message costs one credit</small>
        </article>
        <article className="report-card">
          <span>SMS sent this month</span>
          <strong>{overview.smsUsed}</strong>
          <small>
            {overview.plan.smsIncluded
              ? `${overview.plan.smsIncluded} included each month`
              : "Trial credits only"}
          </small>
        </article>
      </section>

      <Card>
        <div className="card-heading">
          <h2>{overview.plan.id === "ENTERPRISE" ? "Top up SMS" : "Change plan or top up"}</h2>
        </div>
        <BillingActions
          plans={Object.values(PLANS)
            .filter((plan) => plan.priceTzs > 0)
            .map((plan) => ({
              id: plan.id,
              name: plan.name,
              priceTzs: plan.priceTzs,
              priceAnnualTzs: plan.priceAnnualTzs,
              summary: plan.summary,
            }))}
          topups={TOPUPS}
          currentPlan={overview.plan.id}
        />
      </Card>

      <Card>
        <div className="card-heading">
          <h2>Payment history</h2>
        </div>
        {overview.payments.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>What</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {overview.payments.map((payment) => (
                  <tr key={payment.id}>
                    <td>{formatDate(payment.createdAt)}</td>
                    <td>
                      {payment.purpose === "SUBSCRIPTION"
                        ? `${payment.plan ?? ""} subscription`
                        : `${payment.credits ?? 0} SMS credits`}
                    </td>
                    <td className="money-cell">{formatTzs(payment.amountTzs)}</td>
                    <td>{payment.status.toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="row-subtitle">No payments yet. Your first plan is free.</p>
        )}
      </Card>
    </>
  );
}
