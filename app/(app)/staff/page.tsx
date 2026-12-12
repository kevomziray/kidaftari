import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { CreateStaffForm, StaffAccessForm } from "@/components/auth/staff-forms";
import { staffAllowance } from "@/lib/billing";
import { PLANS } from "@/lib/plans";
import { requirePermission } from "@/lib/tenant";
import { prisma } from "@/lib/prisma";

export default async function StaffPage() {
  const actor = await requirePermission("manage_staff");
  const [staff, seats] = await Promise.all([
    prisma.user.findMany({
      where: { businessId: actor.business.id, role: "STAFF" },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        active: true,
        canReverseTransactions: true,
      },
    }),
    staffAllowance(actor.business.id, actor.business.plan),
  ]);

  return (
    <>
      <PageHeader
        title="Staff"
        description={`${seats.used} of ${seats.limit} users on the ${PLANS[actor.business.plan].name} plan. The owner counts as one seat.`}
        actions={
          <Link className="btn-secondary" href="/billing">
            Manage plan
          </Link>
        }
      />
      <div className="content-grid">
        <section className="card">
          <CreateStaffForm />
        </section>
        <section className="card">
          <h2>Your staff</h2>
          {staff.length ? (
            staff.map((member) => <StaffAccessForm key={member.id} staff={member} />)
          ) : (
            <p>No staff added yet.</p>
          )}
        </section>
      </div>
    </>
  );
}
