import type { Metadata } from "next";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { StepUpForm } from "@/components/platform-admin/admin-forms";
import { hasRecentAdminStepUp, requireAdminPage } from "@/lib/admin/auth";
import { firstParam } from "@/lib/admin/data";
import { readPaymentGatewayForAdmin } from "@/lib/admin/operations-data";
import { hasAdminPermission } from "@/lib/admin/roles";
import { savePaymentGatewayAction } from "@/app/platform-admin/operations-actions";
import { primaryOrigin, PROVIDER_LABELS } from "@/lib/payments/config";

export const metadata: Metadata = { title: "Payment gateway" };

export default async function PlatformAdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requireAdminPage("billing:read");
  if (!gate.allowed) return <AdminForbidden section="payment gateway settings" />;
  const params = await searchParams;
  const actor = gate.actor;
  const canManage = hasAdminPermission(actor.role, "payments:manage");
  const stepUp = await hasRecentAdminStepUp(actor);
  const gateway = await readPaymentGatewayForAdmin();
  const callbackUrl = `${primaryOrigin()}/api/payments/palmpesa/callback`;

  const op = firstParam(params.op);
  const error = firstParam(params.error);
  const successMessages: Record<string, string> = {
    saved: "Payment gateway saved. New charges use it immediately.",
  };
  const errorMessages: Record<string, string> = {
    url: "The base URL must start with https://",
    provider: "Unknown provider.",
    stepup: "Confirm your admin password below to unlock changes before saving.",
    permission: "Your role does not have permission to change the gateway.",
    failed: "The gateway could not be saved. Try again.",
  };
  const flash = error ? errorMessages[error] : op ? successMessages[op] : null;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <h1>Payment gateway</h1>
          <p>
            Choose the gateway that collects plan and SMS payments. Customers never see these
            settings. Provider secrets are never displayed.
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
        <h2>Current gateway</h2>
        <div className="pa-table-wrap">
          <table className="pa-table">
            <tbody>
              <tr>
                <th>Provider</th>
                <td>{PROVIDER_LABELS[gateway.provider]}</td>
              </tr>
              <tr>
                <th>Configured in</th>
                <td>
                  {gateway.source === "database"
                    ? "Saved here"
                    : gateway.source === "environment"
                      ? "Environment variables (fallback)"
                      : "Not configured"}
                </td>
              </tr>
              <tr>
                <th>API token</th>
                <td>{gateway.apiToken ? "Configured" : "Missing"}</td>
              </tr>
              <tr>
                <th>Callback signing</th>
                <td>{gateway.signingSecret ? "Enabled" : "Disabled"}</td>
              </tr>
              <tr>
                <th>Callback URL</th>
                <td className="pa-mono">{callbackUrl}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {canManage ? (
        <div className="pa-card">
          <h2>Change gateway</h2>
          <p className="pa-card-sub">
            Changes are audited. The API token and signing secret are stored encrypted and are never
            shown again after saving.
          </p>
          {!stepUp ? (
            <StepUpForm />
          ) : (
            <form action={savePaymentGatewayAction} className="pa-form">
              <label className="pa-field">
                <span>Provider</span>
                <select name="provider" defaultValue={gateway.provider}>
                  <option value="manual">Manual — admin confirms each payment</option>
                  <option value="palmpesa">PalmPesa</option>
                  <option value="azampay">AzamPay</option>
                </select>
                <small>
                  Manual keeps working with no credentials: requests wait for you on the Billing
                  page.
                </small>
              </label>
              <label className="pa-field">
                <span>Base URL</span>
                <input
                  name="baseUrl"
                  defaultValue={gateway.provider === "manual" ? "" : gateway.baseUrl}
                  placeholder="https://palmpesa.co.tz"
                  inputMode="url"
                />
                <small>Leave blank for the provider default.</small>
              </label>
              <label className="pa-field">
                <span>API token</span>
                <input
                  name="apiToken"
                  type="password"
                  autoComplete="off"
                  placeholder="Leave blank to keep the current token"
                />
              </label>
              <label className="pa-field">
                <span>Callback signing secret (optional)</span>
                <input
                  name="signingSecret"
                  type="password"
                  autoComplete="off"
                  placeholder="Only if PalmPesa issued one"
                />
              </label>
              <button type="submit" className="pa-btn pa-btn-primary">
                Save gateway
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="pa-card">
          <p className="pa-muted">Your role can view gateway settings but not change them.</p>
        </div>
      )}

      <div className="pa-card">
        <h2>How each gateway behaves</h2>
        <p className="pa-card-sub">
          PalmPesa: the shop enters a phone number, the customer approves an M-Pesa/Tigo/Airtel
          prompt, and a callback marks the payment paid only when it is COMPLETED. A payment can
          expire after an hour, but a late COMPLETED still counts.
        </p>
        <p className="pa-card-sub">
          AzamPay: same flow through its MNO checkout. Both gateways need a public HTTPS callback;
          the URL above is the PalmPesa one. AzamPay uses{" "}
          <code>/api/payments/azampay/callback</code>.
        </p>
      </div>
    </>
  );
}
