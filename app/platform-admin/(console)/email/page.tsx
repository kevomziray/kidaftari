import type { Metadata } from "next";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { StepUpForm } from "@/components/platform-admin/admin-forms";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import { firstParam } from "@/lib/admin/data";
import { listAdminEmailJobs, readEmailSettingsForAdmin } from "@/lib/admin/operations-data";
import { maskEmail } from "@/lib/admin/format";
import { hasAdminPermission } from "@/lib/admin/roles";
import {
  retryEmailAction,
  saveEmailSettingsAction,
  sendTestEmailAction,
} from "@/app/platform-admin/operations-actions";
import { EMAIL_PROVIDER_LABELS } from "@/lib/email";

export const metadata: Metadata = { title: "Email" };

export default async function PlatformAdminEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("email:read");
  if (!gate.allowed) return <AdminForbidden section="email settings" />;
  const params = await searchParams;
  const actor = gate.actor;
  const canManage = hasAdminPermission(actor.role, "email:manage");
  const stepUp = await hasRecentAdminStepUp(actor);
  const [settings, { jobs, counts }] = await Promise.all([
    readEmailSettingsForAdmin(),
    listAdminEmailJobs(),
  ]);

  const op = firstParam(params.op);
  const error = firstParam(params.error);
  const successMessages: Record<string, string> = {
    saved: "Email settings saved.",
    tested: "Test email accepted by the provider.",
    retried: "Email queued for another attempt.",
  };
  const errorMessages: Record<string, string> = {
    address: "That from-address does not look like an email.",
    to: "Enter a valid address for the test.",
    send: "The provider rejected the test. Check the API key and sender domain.",
    retry: "Only a failed email can be retried.",
    stepup: "Confirm your admin password below to unlock changes before saving or sending.",
    permission: "Your role does not have permission to change email settings.",
    failed: "The action could not be completed. Try again.",
  };
  const flash = error ? errorMessages[error] : op ? successMessages[op] : null;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Email</h1>
          <p>
            Provider used for customer reminder emails and receipts. Only Pro and Enterprise shops
            can send email reminders. Provider secrets are never displayed.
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

      <div className="pa-card">
        <h2>Current email provider</h2>
        <div className="pa-table-wrap">
          <table className="pa-table">
            <tbody>
              <tr>
                <th>Provider</th>
                <td>{EMAIL_PROVIDER_LABELS[settings.provider]}</td>
              </tr>
              <tr>
                <th>API key</th>
                <td>{settings.apiKey ? "Configured" : "Missing"}</td>
              </tr>
              <tr>
                <th>From</th>
                <td>
                  {settings.fromName} &lt;{settings.fromAddress}&gt;
                </td>
              </tr>
              <tr>
                <th>Configured in</th>
                <td>
                  {settings.source === "database"
                    ? "Saved here"
                    : settings.source === "environment"
                      ? "Environment variables (fallback)"
                      : "Not configured"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {canManage ? (
        !stepUp ? (
          <div className="pa-card">
            <h2>Email changes are locked</h2>
            <p className="pa-card-sub">
              Confirm your admin password to unlock provider, test and retry actions for 10 minutes.
            </p>
            <StepUpForm />
          </div>
        ) : (
          <>
            <div className="pa-card">
              <h2>Change provider</h2>
              <form action={saveEmailSettingsAction} className="pa-form">
                <label className="pa-field">
                  <span>Provider</span>
                  <select name="provider" defaultValue={settings.provider}>
                    <option value="console">Console only (nothing is delivered)</option>
                    <option value="resend">Resend (api.resend.com)</option>
                    <option value="postmark">Postmark (api.postmarkapp.com)</option>
                  </select>
                  <small>
                    With console, emails are logged and marked sent without leaving the server —
                    useful until the sending domain is verified.
                  </small>
                </label>
                <label className="pa-field">
                  <span>From name</span>
                  <input
                    name="fromName"
                    defaultValue={settings.fromName}
                    maxLength={120}
                    placeholder="KREDOO"
                  />
                </label>
                <label className="pa-field">
                  <span>From address</span>
                  <input
                    name="fromAddress"
                    type="email"
                    defaultValue={settings.fromAddress}
                    maxLength={320}
                    placeholder="reminders@kredoo.avast.co.tz"
                  />
                  <small>
                    Must be on a domain verified with the provider (SPF, DKIM and DMARC).
                  </small>
                </label>
                <label className="pa-field">
                  <span>API key</span>
                  <input
                    name="apiKey"
                    type="password"
                    autoComplete="off"
                    placeholder="Leave blank to keep the current key"
                  />
                  <small>Stored encrypted; never shown again.</small>
                </label>
                <button type="submit" className="pa-btn pa-btn-primary">
                  Save email settings
                </button>
              </form>
            </div>

            <div className="pa-card">
              <h2>Send a test email</h2>
              <form action={sendTestEmailAction} className="pa-form-inline">
                <label className="pa-field">
                  <span>Send to</span>
                  <input name="to" type="email" placeholder="you@example.com" required />
                </label>
                <button type="submit" className="pa-btn pa-btn-secondary">
                  Send test
                </button>
              </form>
            </div>
          </>
        )
      ) : (
        <div className="pa-card">
          <p className="pa-muted">
            Your role can view email status and the log but not change the provider.
          </p>
        </div>
      )}

      <div className="pa-card">
        <h2>Email log</h2>
        <p className="pa-card-sub">
          {counts.PENDING ?? 0} pending · {counts.SENT ?? 0} sent · {counts.FAILED ?? 0} failed ·{" "}
          {counts.CANCELLED ?? 0} cancelled. Recipient addresses are masked.
        </p>
        {jobs.length ? (
          <div className="pa-table-wrap">
            <table className="pa-table">
              <thead>
                <tr>
                  <th>Created</th>
                  <th>Kind</th>
                  <th>To</th>
                  <th>Status</th>
                  <th>Sent</th>
                  <th>Detail</th>
                  {canManage && stepUp ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      {job.createdAt.toLocaleString("en-GB", { timeZone: "Africa/Dar_es_Salaam" })}
                    </td>
                    <td>{job.kind}</td>
                    <td>{maskEmail(job.toEmail)}</td>
                    <td>{job.status}</td>
                    <td>
                      {job.sentAt
                        ? job.sentAt.toLocaleString("en-GB", { timeZone: "Africa/Dar_es_Salaam" })
                        : "—"}
                    </td>
                    <td className="pa-muted">{job.error ?? ""}</td>
                    {canManage && stepUp ? (
                      <td>
                        {job.status === "FAILED" ? (
                          <form action={retryEmailAction}>
                            <input type="hidden" name="emailId" value={job.id} />
                            <button type="submit" className="pa-btn pa-btn-secondary">
                              Retry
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
          <p className="pa-empty">No emails yet. Receipts and reminders will appear here.</p>
        )}
      </div>
    </>
  );
}
