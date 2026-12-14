import Link from "next/link";
import {
  addSmsCreditsAction,
  confirmBillingPaymentAction,
  deletePaymentAction,
  markPaymentNotReceivedAction,
  setBusinessAccessAction,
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
  "not-received": {
    tone: "success",
    text: "Payment cancelled as not received. The owner was texted to pay again.",
  },
  deleted: { tone: "success", text: "Unpaid payment record deleted." },
  cannot: { tone: "warning", text: "Only a pending payment can be cancelled or deleted." },
  suspended: { tone: "success", text: "Shop suspended and every session signed out." },
  restored: { tone: "success", text: "Shop access restored." },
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
      take: 100,
      select: {
        id: true,
        businessName: true,
        businessPhone: true,
        businessEmail: true,
        address: true,
        active: true,
        plan: true,
        smsCredits: true,
        planRenewsAt: true,
        createdAt: true,
        _count: { select: { customers: true, users: true } },
        users: {
          orderBy: { createdAt: "asc" },
          take: 25,
          select: {
            id: true,
            name: true,
            role: true,
            phone: true,
            email: true,
            active: true,
            lastLoginAt: true,
          },
        },
      },
    }),
    prisma.billingPayment.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "desc" },
      take: 20,
      include: { business: { select: { businessName: true } } },
    }),
  ]);
  const flash = (params.payment ? messages[params.payment] : null) ?? null;

  return (
    <>
      <PageHeader
        title="Shops and billing"
        description="Owners, contacts, plans and access. Prices are never visible to other shops."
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
                      <div className="payment-actions">
                        <form action={confirmBillingPaymentAction}>
                          <input type="hidden" name="paymentId" value={payment.id} />
                          <button className="btn-secondary product-restore" type="submit">
                            Mark paid
                          </button>
                        </form>
                        <form action={markPaymentNotReceivedAction}>
                          <input type="hidden" name="paymentId" value={payment.id} />
                          <button className="btn-secondary product-restore" type="submit">
                            Not received
                          </button>
                        </form>
                        <form action={deletePaymentAction}>
                          <input type="hidden" name="paymentId" value={payment.id} />
                          <button className="btn-danger product-restore" type="submit">
                            Delete
                          </button>
                        </form>
                      </div>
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
        {businesses.map((business) => {
          const owner = business.users.find((user) => user.role === "OWNER");
          const staff = business.users.filter((user) => user.role !== "OWNER");
          return (
            <article className="admin-business" key={business.id}>
              <div className="admin-business-head">
                <div>
                  <h3>{business.businessName}</h3>
                  <p className="row-subtitle">
                    {business._count.customers} customers · {business._count.users} users ·{" "}
                    {business.smsCredits} SMS credits · joined {formatDate(business.createdAt)}
                  </p>
                </div>
                <span
                  className={
                    business.active ? "status-badge status-active" : "status-badge status-reversed"
                  }
                >
                  {business.active ? "Active" : "Suspended"}
                </span>
              </div>

              <div className="admin-contact-grid">
                <div>
                  <strong>Owner</strong>
                  <span>{owner?.name ?? "No owner record"}</span>
                  <span>{owner?.phone ?? business.businessPhone ?? "No phone"}</span>
                  <span>{owner?.email ?? business.businessEmail ?? "No email"}</span>
                  <span className="row-subtitle">
                    {owner?.lastLoginAt
                      ? `Last seen ${formatDate(owner.lastLoginAt)}`
                      : "Never signed in"}
                  </span>
                </div>
                <div>
                  <strong>Shop contact</strong>
                  <span>{business.businessPhone ?? "No phone"}</span>
                  <span>{business.businessEmail ?? "No email"}</span>
                  <span>{business.address ?? "No address"}</span>
                </div>
                <div>
                  <strong>Staff contacts</strong>
                  {staff.length ? (
                    <ul className="admin-contact-list">
                      {staff.map((member) => (
                        <li key={member.id}>
                          {member.name}
                          {member.active ? "" : " (inactive)"} ·{" "}
                          {member.phone ?? member.email ?? "no contact"}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="row-subtitle">No staff accounts yet.</span>
                  )}
                </div>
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
                <form action={setBusinessAccessAction}>
                  <input type="hidden" name="businessId" value={business.id} />
                  <input type="hidden" name="active" value={business.active ? "false" : "true"} />
                  <button
                    className={
                      business.active
                        ? "btn-danger product-restore"
                        : "btn-secondary product-restore"
                    }
                    type="submit"
                  >
                    {business.active ? "Suspend access" : "Restore access"}
                  </button>
                </form>
              </div>
            </article>
          );
        })}
      </div>
    </>
  );
}
