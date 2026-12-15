import {
  setCreditReceiptsAction,
  setEmailReceiptsAction,
  setEmailRemindersAction,
} from "@/app/actions/business";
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
  searchParams: Promise<{ device?: string; email?: string; receipts?: string }>;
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
  const creditReceiptsOn = b.sendCreditConfirmations ?? b.plan !== "FREE";
  const emailReceiptsOn = b.sendEmailReceipts ?? (b.plan === "PRO" || b.plan === "ENTERPRISE");
  const receiptsFlash = params.receipts
    ? {
        tone: "success" as const,
        text:
          params.receipts === "credit-on"
            ? "SMS credit receipts are on."
            : params.receipts === "credit-off"
              ? "SMS credit receipts are off."
              : params.receipts === "email-on"
                ? "Email receipts are on."
                : "Email receipts are off.",
      }
    : null;
  const emailFlash =
    params.email === "on"
      ? {
          tone: "success" as const,
          text: "Email reminders are on. Turn on individual customers below.",
        }
      : params.email === "off"
        ? { tone: "success" as const, text: "Email reminders are off." }
        : null;

  return (
    <>
      <PageHeader title="Settings" description="Your business details and preferences." />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}
      {emailFlash ? <FlashMessage message={emailFlash.text} tone={emailFlash.tone} /> : null}
      {receiptsFlash ? (
        <FlashMessage message={receiptsFlash.text} tone={receiptsFlash.tone} />
      ) : null}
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
          <h2>Customer receipts</h2>
        </div>
        <p className="row-subtitle">
          Every credit and every payment can send the customer a receipt. Receipts are transactional
          confirmations, separate from reminders: they are not affected by the customer&apos;s
          reminder setting, and email receipts go out immediately.
        </p>
        <div className="receipts-row">
          <form action={setCreditReceiptsAction} className="form-actions">
            <input type="hidden" name="enabled" value={creditReceiptsOn ? "false" : "true"} />
            <button className={creditReceiptsOn ? "btn-secondary" : "btn-primary"} type="submit">
              {creditReceiptsOn ? "Turn off SMS credit receipts" : "Turn on SMS credit receipts"}
            </button>
            <span className="row-subtitle">
              {creditReceiptsOn ? "On" : "Off"} — each SMS uses 1 SMS credit. Payment receipts are
              set above under &quot;Payment confirmation SMS&quot;.
            </span>
          </form>
          <form action={setEmailReceiptsAction} className="form-actions">
            <input type="hidden" name="enabled" value={emailReceiptsOn ? "false" : "true"} />
            <button className={emailReceiptsOn ? "btn-secondary" : "btn-primary"} type="submit">
              {emailReceiptsOn ? "Turn off email receipts" : "Turn on email receipts"}
            </button>
            <span className="row-subtitle">
              {b.plan === "PRO" || b.plan === "ENTERPRISE"
                ? `${emailReceiptsOn ? "On" : "Off"} — free, sent to customers who have an email address.`
                : "Email receipts are part of Pro and Enterprise."}
            </span>
          </form>
        </div>
      </Card>
      <Card>
        <div className="card-heading">
          <h2>Email reminders</h2>
        </div>
        <p className="row-subtitle">
          A professional email reminder is sent to customers who have an email address and email
          reminders turned on. Thirty minutes before every email, you get an SMS so you can record a
          payment and stop it.
        </p>
        {b.plan === "PRO" || b.plan === "ENTERPRISE" ? (
          <form action={setEmailRemindersAction} className="form-actions">
            <input
              type="hidden"
              name="enabled"
              value={b.emailRemindersEnabled ? "false" : "true"}
            />
            <button
              className={b.emailRemindersEnabled ? "btn-secondary" : "btn-primary"}
              type="submit"
            >
              {b.emailRemindersEnabled ? "Turn off email reminders" : "Turn on email reminders"}
            </button>
            <span className="row-subtitle">
              Email reminders are currently {b.emailRemindersEnabled ? "on" : "off"}.
            </span>
          </form>
        ) : (
          <p className="row-subtitle">
            Email reminders are part of Pro and Enterprise.{" "}
            <a href="/billing" className="notice-link">
              See plans
            </a>
          </p>
        )}
      </Card>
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
