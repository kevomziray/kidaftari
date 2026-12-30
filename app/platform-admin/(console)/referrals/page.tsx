import type { Metadata } from "next";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { StepUpForm } from "@/components/platform-admin/admin-forms";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import { firstParam } from "@/lib/admin/data";
import { listAdminReferrals } from "@/lib/admin/operations-data";
import { formatAdminDateTime } from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";
import { reverseReferralAction } from "@/app/platform-admin/operations-actions";

export const metadata: Metadata = { title: "Referrals" };

const statusLabel: Record<string, string> = {
  PENDING: "Waiting for a payment",
  QUALIFIED: "Vesting",
  REWARDED: "Rewarded",
  REVERSED: "Reversed",
  CAPPED: "Capped",
};

export default async function PlatformAdminReferralsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("referrals:read");
  if (!gate.allowed) return <AdminForbidden section="referrals" />;
  const params = await searchParams;
  const actor = gate.actor;
  const canManage = hasAdminPermission(actor.role, "referrals:manage");
  const stepUp = await hasRecentAdminStepUp(actor);
  const referrals = await listAdminReferrals();

  const counts = referrals.reduce<Record<string, number>>((acc, item) => {
    acc[item.status] = (acc[item.status] ?? 0) + 1;
    return acc;
  }, {});
  const op = firstParam(params.op);
  const error = firstParam(params.error);
  const successMessages: Record<string, string> = {
    reversed: "Reward reversed and credits removed.",
  };
  const errorMessages: Record<string, string> = {
    "not-rewarded": "Only a rewarded referral can be reversed.",
    stepup: "Confirm your admin password below to unlock referral changes.",
    permission: "Your role does not have permission to reverse referrals.",
    missing: "That referral was not found.",
    failed: "The referral could not be reversed. Try again.",
  };
  const flash = error ? errorMessages[error] : op ? successMessages[op] : null;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Referrals</h1>
          <p>
            Every shop that arrived through a referral link. Rewards are SMS credits, granted after
            the first payment and a 14-day hold. Reversal is audited.
          </p>
        </div>
      </div>

      {flash ? (
        <p
          className={`pa-message ${error ? "pa-message-error" : "pa-message-success"}`}
          role={error ? "alert" : "status"}
        >
          {flash}
        </p>
      ) : null}

      <div className="pa-grid pa-grid-4">
        {(["PENDING", "QUALIFIED", "REWARDED", "CAPPED"] as const).map((status) => (
          <div className="pa-stat" key={status}>
            <span>{statusLabel[status]}</span>
            <strong>{counts[status] ?? 0}</strong>
          </div>
        ))}
      </div>

      {canManage && !stepUp ? (
        <div className="pa-card">
          <h2>Referral changes are locked</h2>
          <p className="pa-card-sub">
            Confirm your admin password to unlock reward reversals for 10 minutes.
          </p>
          <StepUpForm />
        </div>
      ) : null}

      <div className="pa-card">
        <h2>Recent referrals</h2>
        <p className="pa-card-sub">
          Read-only unless your role can reverse rewards and changes are unlocked.
        </p>
        {referrals.length ? (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Referrer</th>
                  <th>New shop</th>
                  <th>Status</th>
                  <th>Credits (referrer / new shop)</th>
                  {canManage && stepUp ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {referrals.map((referral) => (
                  <tr key={referral.id}>
                    <td>{formatAdminDateTime(referral.createdAt)}</td>
                    <td>{referral.referrerName ?? referral.referrerId.slice(0, 8)}</td>
                    <td>{referral.refereeName ?? referral.refereeId.slice(0, 8)}</td>
                    <td>
                      {statusLabel[referral.status] ?? referral.status}
                      {referral.note ? (
                        <div className="pa-muted" style={{ fontSize: 11 }}>
                          {referral.note}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      {referral.rewardReferrerUnits} / {referral.rewardRefereeUnits}
                    </td>
                    {canManage && stepUp ? (
                      <td>
                        {referral.status === "REWARDED" ? (
                          <form action={reverseReferralAction}>
                            <input type="hidden" name="referralId" value={referral.id} />
                            <button type="submit" className="pa-btn pa-btn-danger">
                              Reverse
                            </button>
                          </form>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="pa-empty">No referrals yet. Share links appear on each shop dashboard.</p>
        )}
      </div>
    </>
  );
}
