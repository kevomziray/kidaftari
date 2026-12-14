import Link from "next/link";
import { reverseReferralAction } from "@/app/actions/admin-referrals";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/formatters";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/platform-auth";

export const dynamic = "force-dynamic";

const statusLabel: Record<string, string> = {
  PENDING: "Waiting for a payment",
  QUALIFIED: "Vesting",
  REWARDED: "Rewarded",
  REVERSED: "Reversed",
  CAPPED: "Capped",
};

export default async function AdminReferralsPage({
  searchParams,
}: {
  searchParams: Promise<{ reversed?: string; error?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;

  const referrals = await prisma.referral.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const ids = [...new Set(referrals.flatMap((item) => [item.referrerId, item.refereeId]))];
  const businesses = await prisma.business.findMany({
    where: { id: { in: ids } },
    select: { id: true, businessName: true },
  });
  const names = new Map(businesses.map((business) => [business.id, business.businessName]));

  const counts = referrals.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});

  const flash =
    params.reversed === "1"
      ? { tone: "success" as const, text: "Reward reversed and credits removed." }
      : params.error === "not-rewarded"
        ? { tone: "warning" as const, text: "Only a rewarded referral can be reversed." }
        : null;

  return (
    <>
      <PageHeader
        title="Referrals"
        description="Every shop that arrived through a referral link. Rewards are SMS credits, granted after the first payment and a 14-day hold."
        actions={
          <Link className="btn-secondary" href="/admin">
            Overview
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}

      <section className="report-grid">
        {(["PENDING", "QUALIFIED", "REWARDED", "CAPPED"] as const).map((status) => (
          <article className="report-card" key={status}>
            <span>{statusLabel[status]}</span>
            <strong>{counts[status] ?? 0}</strong>
          </article>
        ))}
      </section>

      <Card>
        <div className="card-heading">
          <h2>Recent referrals</h2>
        </div>
        {referrals.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Referrer</th>
                  <th>New shop</th>
                  <th>Status</th>
                  <th>Credits</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {referrals.map((referral) => (
                  <tr key={referral.id}>
                    <td>{formatDate(referral.createdAt)}</td>
                    <td>{names.get(referral.referrerId) ?? referral.referrerId.slice(0, 8)}</td>
                    <td>{names.get(referral.refereeId) ?? referral.refereeId.slice(0, 8)}</td>
                    <td>
                      {statusLabel[referral.status] ?? referral.status}
                      {referral.note ? (
                        <span className="table-subtle"> · {referral.note}</span>
                      ) : null}
                    </td>
                    <td className="money-cell">
                      {referral.rewardReferrerUnits} / {referral.rewardRefereeUnits}
                    </td>
                    <td>
                      {referral.status === "REWARDED" ? (
                        <form action={reverseReferralAction}>
                          <input type="hidden" name="referralId" value={referral.id} />
                          <button className="btn-danger product-restore" type="submit">
                            Reverse
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="row-subtitle">
            No referrals yet. Share links appear on each shop dashboard.
          </p>
        )}
      </Card>
    </>
  );
}
