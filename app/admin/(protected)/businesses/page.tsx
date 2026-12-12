import Link from "next/link";
import {
  addSmsCreditsAction,
  confirmBillingPaymentAction,
  setBusinessPlanAction,
} from "@/app/actions/admin-billing";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { formatDate, formatTzs } from "@/lib/formatters";
import { prisma } from "@/lib/prisma";
import type { Plan } from "@prisma/client";

export const dynamic = "force-dynamic";

const plans: Plan[] = ["FREE", "STARTER", "PRO", "ENTERPRISE"];

const messages: Record<string, { tone: "success" | "warning"; text: string }> = {
  planUpdated: { tone: "success", text: "Plan updated." },
  creditsAdded: { tone: "success", text: "SMS credits added." },
  paymentConfirmed: { tone: "success", text: "Payment marked as paid and applied." },
  missing: { tone: "warning", text: "That record was not found." },
  plan: { tone: "warning", text: "Unknown plan." },
  credits: { tone: "warning", text: "Enter a whole number of credits between 1 and 10,000." },
};

export default async function AdminBusinessesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const [businesses, pending] = await Promise.all([
    prisma.business.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        businessName: true,
        plan: true,
        smsCredits: true,
        planRenewsAt: true,
        createdAt: true,
        _count: { select: { customers: true } },
      },
      take: 100,
    }),
    prisma.billingPayment.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { business: { select: { businessName: true } } },
    }),
  ]);
  const flashKey = Object.keys(messages).find((key) => params[key]);
  const flash = flashKey ? messages[flashKey] : null;

  return (
    <>
      <PageHeader
        title="Shops and billing"
        description="Plans, SMS credits and pending payments. Prices are never visible to other shops."
        actions={
          <Link className="btn-secondary" href="/admin">
            Overview
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}

      <Card>
        <div className="card-heading">
          <h2>Pending payments</h2>
        </div>
        {pending.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Shop</th>
                  <th>What</th>
                  <th>Amount</th>
                  <th>Period</th>
                  <th>Phone</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {pending.map((payment) => (
                  <tr key={payment.id}>
                    <td>{payment.business.businessName}</td>
                    <td>
                      {payment.purpose === "SUBSCRIPTION"
                        ? `${payment.plan ?? ""} subscription`
                        : `${payment.credits ?? 0} SMS credits`}
                    </td>
                    <td className="money-cell">{formatTzs(payment.amountTzs)}</td>
                    <td>{payment.cycle === "ANNUAL" ? "yearly" : "monthly"}</td>
                    <td>{payment.payerPhone ?? "—"}</td>
                    <td>{formatDate(payment.createdAt)}</td>
                    <td>
                      <form action={confirmBillingPaymentAction}>
                        <input type="hidden" name="paymentId" value={payment.id} />
                        <button className="btn-secondary product-restore" type="submit">
                          Mark paid
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="row-subtitle">No pending payments.</p>
        )}
      </Card>

      <div className="admin-business-list">
        {businesses.map((business) => (
          <article className="admin-business" key={business.id}>
            <div>
              <h3>{business.businessName}</h3>
              <p className="row-subtitle">
                {business._count.customers} customers · {business.smsCredits} SMS credits · joined{" "}
                {formatDate(business.createdAt)}
                {business.planRenewsAt ? ` · renews ${formatDate(business.planRenewsAt)}` : ""}
              </p>
            </div>
            <div className="admin-business-actions">
              <form action={setBusinessPlanAction} className="admin-inline-form">
                <input type="hidden" name="businessId" value={business.id} />
                <select name="plan" defaultValue={business.plan} aria-label="Plan">
                  {plans.map((plan) => (
                    <option value={plan} key={plan}>
                      {plan}
                    </option>
                  ))}
                </select>
                <button className="btn-secondary product-restore" type="submit">
                  Set plan
                </button>
              </form>
              <form action={addSmsCreditsAction} className="admin-inline-form">
                <input type="hidden" name="businessId" value={business.id} />
                <input
                  name="credits"
                  type="number"
                  min="1"
                  max="10000"
                  placeholder="credits"
                  aria-label="SMS credits to add"
                  required
                />
                <button className="btn-secondary product-restore" type="submit">
                  Add credits
                </button>
              </form>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
