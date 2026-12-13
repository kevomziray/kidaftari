import { revokeOtherSessionsAction, revokeSessionAction } from "@/app/actions/sessions";
import { BusinessSettingsForm } from "@/components/auth/business-settings-form";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { getSession } from "@/lib/auth";
import { deviceLabel } from "@/lib/device";
import { formatDate } from "@/lib/formatters";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/tenant";

const deviceMessages: Record<string, { tone: "success" | "warning"; text: string }> = {
  revoked: { tone: "success", text: "That device has been signed out." },
  "others-signed-out": { tone: "success", text: "Every other device has been signed out." },
  invalid: { tone: "warning", text: "That device could not be found." },
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ device?: string }>;
}) {
  const { business: b } = await requirePermission("manage_business");
  const [session, sessions, params] = await Promise.all([
    getSession(),
    prisma.userSession.findMany({
      where: {
        user: { businessId: b.id },
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastUsedAt: "desc" },
      take: 20,
      select: {
        id: true,
        userAgent: true,
        ipAddress: true,
        lastUsedAt: true,
        createdAt: true,
        user: { select: { name: true } },
      },
    }),
    searchParams,
  ]);
  const flash = params.device ? deviceMessages[params.device] : null;

  return (
    <>
      <PageHeader title="Settings" description="Your business details and preferences." />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}
      <BusinessSettingsForm
        business={{
          businessName: b.businessName,
          businessPhone: b.businessPhone,
          businessEmail: b.businessEmail,
          address: b.address,
          language: b.language,
          defaultCreditDueDays: b.defaultCreditDueDays,
          remindersEnabled: b.remindersEnabled,
          reminderDaysBeforeDue: b.reminderDaysBeforeDue,
          overdueReminderIntervalDays: b.overdueReminderIntervalDays,
          reminderLocalTime: b.reminderLocalTime,
          sendPaymentConfirmations: b.sendPaymentConfirmations,
        }}
      />
      <Card>
        <div className="card-heading">
          <h2>Where you are signed in</h2>
        </div>
        <p className="row-subtitle">
          One login can be active on two devices. A third sign-in signs the oldest one out, so a
          shared password does not work quietly.
        </p>
        <ul className="device-list">
          {sessions.map((entry) => (
            <li key={entry.id}>
              <div>
                <strong>
                  {deviceLabel(entry.userAgent)}
                  {session?.id === entry.id ? " · this device" : ""}
                </strong>
                <span className="row-subtitle">
                  {entry.user.name} · {entry.ipAddress ?? "address unknown"} · last used{" "}
                  {formatDate(entry.lastUsedAt ?? entry.createdAt)}
                </span>
              </div>
              <form action={revokeSessionAction}>
                <input type="hidden" name="sessionId" value={entry.id} />
                <button className="btn-secondary product-restore" type="submit">
                  Sign out
                </button>
              </form>
            </li>
          ))}
        </ul>
        {sessions.length > 1 ? (
          <form action={revokeOtherSessionsAction} className="device-actions">
            <button className="btn-secondary" type="submit">
              Sign out every other device
            </button>
          </form>
        ) : null}
      </Card>
    </>
  );
}
