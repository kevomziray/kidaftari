import type { Metadata } from "next";
import Link from "next/link";
import { AdminForbidden } from "@/components/platform-admin/admin-forbidden";
import { MfaManager } from "@/components/platform-admin/admin-mfa-forms";
import { requireAdminPage } from "@/lib/admin/auth";
import { getAdminMfaStatus, getAdminPendingMfaSecret } from "@/lib/admin/data";
import { totpUri } from "@/lib/admin/totp";

export const metadata: Metadata = { title: "Two-factor authentication" };

export default async function PlatformAdminMfaSettingsPage() {
  const gate = await requireAdminPage("settings:read");
  if (!gate.allowed) return <AdminForbidden section="MFA settings" />;
  const actor = gate.actor;
  const status = await getAdminMfaStatus(actor.id);
  const pendingSecret = status.mfaEnabled ? null : await getAdminPendingMfaSecret(actor.id);
  const pendingUri = pendingSecret ? totpUri(pendingSecret, actor.email) : null;

  return (
    <>
      <div className="pa-page-head">
        <div>
          <p className="eyebrow">
            <Link href="/platform-admin/settings">← Admin settings</Link>
          </p>
          <h1>Two-factor authentication</h1>
          <p>
            Protect your admin account with an authenticator app. MFA is separate from shop-owner
            sign-in and applies only to this console.
          </p>
        </div>
      </div>

      <MfaManager
        mfaEnabled={status.mfaEnabled}
        pendingSecret={pendingSecret}
        otpauthUri={pendingUri}
        unusedRecoveryCodes={status.unusedRecoveryCodes}
      />

      <div className="pa-card">
        <h2>How it works</h2>
        <ul className="pa-gaps">
          <li>After your password is accepted, you must enter a 6-digit authenticator code.</li>
          <li>
            Ten one-time recovery codes are generated when you enable MFA. Store them offline; they
            cannot be viewed again.
          </li>
          <li>
            The authenticator secret is encrypted at rest and is never included in audit logs or
            returned by the API.
          </li>
          <li>Enabling or disabling MFA requires your current password (step-up).</li>
        </ul>
      </div>
    </>
  );
}
