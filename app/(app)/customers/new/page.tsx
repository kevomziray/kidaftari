import Link from "next/link";
import { CustomerForm } from "@/components/customers/customer-form";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { customerAllowance, planOf } from "@/lib/billing";
import { PLANS } from "@/lib/plans";
import { formatTzs } from "@/lib/formatters";
import { requireActor } from "@/lib/tenant";

export default async function NewCustomerPage() {
  const actor = await requireActor();
  const allowance = await customerAllowance(actor.business.id, actor.business.plan);
  const upgrade = allowance.allowed ? null : PLANS.STARTER;

  return (
    <>
      <PageHeader
        title="Add customer"
        description="Add only the details you need. You can fill in the rest later."
        actions={
          <Link className="btn-secondary" href="/customers">
            Cancel
          </Link>
        }
      />
      {upgrade ? (
        <Card>
          <div className="card-heading">
            <h2>You have reached your plan limit</h2>
          </div>
          <p className="row-subtitle">
            The {planOf(actor.business.plan).name} plan covers{" "}
            {planOf(actor.business.plan).customerLimit} customers and you already have{" "}
            {allowance.used}. Starter covers {upgrade.customerLimit} customers for{" "}
            {formatTzs(upgrade.priceTzs)} a month, or {formatTzs(upgrade.priceAnnualTzs)} a year.
          </p>
          <div className="form-actions">
            <Link className="btn-primary" href="/billing">
              See plans
            </Link>
            <Link className="btn-secondary" href="/customers">
              Back to customers
            </Link>
          </div>
        </Card>
      ) : (
        <CustomerForm />
      )}
    </>
  );
}
