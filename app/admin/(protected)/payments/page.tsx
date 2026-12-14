import Link from "next/link";
import { savePaymentGatewayAction } from "@/app/actions/admin-payments";
import { FlashMessage } from "@/components/flash-message";
import { PageHeader } from "@/components/page-header";
import { Card } from "@/components/ui/card";
import { getPaymentGateway, primaryOrigin, PROVIDER_LABELS } from "@/lib/payments/config";
import { requireAdmin } from "@/lib/platform-auth";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireAdmin();
  const [gateway, params] = await Promise.all([getPaymentGateway(), searchParams]);
  const callbackUrl = `${primaryOrigin()}/api/payments/palmpesa/callback`;

  const flash =
    params.saved === "1"
      ? { tone: "success" as const, text: "Payment gateway saved. New charges use it immediately." }
      : params.error === "url"
        ? { tone: "warning" as const, text: "The base URL must start with https://" }
        : params.error === "provider"
          ? { tone: "warning" as const, text: "Unknown provider." }
          : null;

  return (
    <>
      <PageHeader
        title="Payments"
        description="Choose the gateway that collects plan and SMS payments. Customers never see these settings."
        actions={
          <Link className="btn-secondary" href="/admin">
            Overview
          </Link>
        }
      />
      {flash ? <FlashMessage message={flash.text} tone={flash.tone} /> : null}

      <Card>
        <div className="card-heading">
          <h2>Current gateway</h2>
        </div>
        <div className="table-wrap">
          <table className="data-table">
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
                <td className="table-subtle">{callbackUrl}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <div className="card-heading">
          <h2>Change gateway</h2>
        </div>
        <form action={savePaymentGatewayAction} className="form-card">
          <label className="field">
            <span>Provider</span>
            <select name="provider" defaultValue={gateway.provider}>
              <option value="manual">Manual — admin confirms each payment</option>
              <option value="palmpesa">PalmPesa</option>
              <option value="azampay">AzamPay</option>
            </select>
            <small className="field-hint">
              Manual keeps working with no credentials: requests wait for you on the Shops page.
            </small>
          </label>

          <label className="field">
            <span>Base URL</span>
            <input
              name="baseUrl"
              defaultValue={gateway.provider === "manual" ? "" : gateway.baseUrl}
              placeholder="https://palmpesa.co.tz"
              inputMode="url"
            />
            <small className="field-hint">Leave blank for the provider default.</small>
          </label>

          <label className="field">
            <span>API token</span>
            <input
              name="apiToken"
              type="password"
              autoComplete="off"
              placeholder="Leave blank to keep the current token"
            />
            <small className="field-hint">
              Stored encrypted. It is never shown again after saving.
            </small>
          </label>

          <label className="field">
            <span>Callback signing secret (optional)</span>
            <input
              name="signingSecret"
              type="password"
              autoComplete="off"
              placeholder="Only if PalmPesa issued one"
            />
          </label>

          <button className="btn-primary" type="submit">
            Save gateway
          </button>
        </form>
      </Card>

      <Card>
        <div className="card-heading">
          <h2>How each gateway behaves</h2>
        </div>
        <p className="row-subtitle">
          PalmPesa: the shop enters a phone number, the customer approves an M-Pesa/Tigo/Airtel
          prompt, and a callback marks the payment paid only when it is COMPLETED. A payment can
          expire after an hour, but a late COMPLETED still counts.
        </p>
        <p className="row-subtitle">
          AzamPay: same flow through its MNO checkout. Both gateways need a public HTTPS callback;
          the URL above is the PalmPesa one. AzamPay uses{" "}
          <code>/api/payments/azampay/callback</code>.
        </p>
      </Card>
    </>
  );
}
