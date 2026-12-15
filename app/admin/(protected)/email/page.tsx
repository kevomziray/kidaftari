import Link from "next/link";
import { saveEmailSettingsAction, sendTestEmailAction } from "@/app/actions/admin-email";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { EMAIL_PROVIDER_LABELS, getEmailSettings } from "@/lib/email";
import { requireAdmin } from "@/lib/platform-auth";

export const dynamic = "force-dynamic";

export default async function AdminEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; tested?: string; error?: string }>;
}) {
  await requireAdmin();
  const [settings, params] = await Promise.all([getEmailSettings(), searchParams]);

  const flash =
    params.saved === "1"
      ? { tone: "success" as const, text: "Email settings saved." }
      : params.tested === "1"
        ? { tone: "success" as const, text: "Test email accepted by the provider." }
        : params.error === "address"
          ? { tone: "warning" as const, text: "That from-address does not look like an email." }
          : params.error === "to"
            ? { tone: "warning" as const, text: "Enter a valid address for the test." }
            : params.error === "send"
              ? {
                  tone: "warning" as const,
                  text: "The provider rejected the test. Check the API key and sender domain.",
                }
              : null;

  return (
    <>
      <PageHeader
        title="Email"
        description="Provider used for customer reminder emails. Only Pro and Enterprise shops can send them."
        actions={
          <Link className="btn-secondary" href="/admin">
            Overview
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}

      <Card>
        <div className="card-heading">
          <h2>Current email provider</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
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
                      : "Console only"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="card-heading">
          <h2>Change provider</h2>
        </div>
        <form action={saveEmailSettingsAction} className="form-card">
          <label className="field">
            <span>Provider</span>
            <select name="provider" defaultValue={settings.provider}>
              <option value="console">Console only (nothing is delivered)</option>
              <option value="resend">Resend (api.resend.com)</option>
              <option value="postmark">Postmark (api.postmarkapp.com)</option>
            </select>
            <small className="field-hint">
              With console, emails are logged and marked sent without leaving the server — useful
              until the sending domain is verified.
            </small>
          </label>
          <label className="field">
            <span>From name</span>
            <input
              name="fromName"
              defaultValue={settings.fromName}
              maxLength={120}
              placeholder="KREDOO"
            />
          </label>
          <label className="field">
            <span>From address</span>
            <input
              name="fromAddress"
              type="email"
              defaultValue={settings.fromAddress}
              maxLength={320}
              placeholder="reminders@kredoo.avast.co.tz"
            />
            <small className="field-hint">
              Must be on a domain verified with the provider (SPF, DKIM and DMARC records).
            </small>
          </label>
          <label className="field">
            <span>API key</span>
            <input
              name="apiKey"
              type="password"
              autoComplete="off"
              placeholder="Leave blank to keep the current key"
            />
            <small className="field-hint">Stored encrypted; never shown again.</small>
          </label>
          <button className="btn-primary" type="submit">
            Save email settings
          </button>
        </form>
      </Card>

      <Card>
        <div className="card-heading">
          <h2>Send a test email</h2>
        </div>
        <form action={sendTestEmailAction} className="form-card">
          <label className="field">
            <span>Send to</span>
            <input name="to" type="email" placeholder="you@example.com" required />
          </label>
          <button className="btn-secondary" type="submit">
            Send test
          </button>
        </form>
      </Card>
    </>
  );
}
