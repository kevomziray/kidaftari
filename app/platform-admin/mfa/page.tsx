import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MfaManager } from "@/components/platform-admin/admin-mfa-forms";
import { logoutAdminAction } from "@/app/platform-admin/actions";
import { getAdminActor } from "@/lib/admin/auth";
import { getAdminMfaStatus, getAdminPendingMfaSecret } from "@/lib/admin/data";
import { totpUri } from "@/lib/admin/totp";

export const metadata: Metadata = { title: "MFA required" };

export default async function PlatformAdminMfaRequiredPage() {
  const actor = await getAdminActor();
  if (!actor) redirect("/platform-admin/login");

  const status = await getAdminMfaStatus(actor.id);
  const pendingSecret = status.mfaEnabled ? null : await getAdminPendingMfaSecret(actor.id);
  const pendingUri = pendingSecret ? totpUri(pendingSecret, actor.email) : null;

  return (
    <main className="pa-content" style={{ maxWidth: 780, margin: "0 auto", paddingTop: 36 }}>
      <div className="pa-page-head">
        <div>
          <p className="eyebrow">Platform admin · {actor.email}</p>
          <h1>Two-factor authentication required</h1>
          <p>
            All platform admins must enable an authenticator app before using the console. Your
            account is limited to this page until MFA is active. Sign out if you cannot complete
            setup.
          </p>
        </div>
      </div>

      <MfaManager
        mfaEnabled={status.mfaEnabled}
        pendingSecret={pendingSecret}
        otpauthUri={pendingUri}
        unusedRecoveryCodes={status.unusedRecoveryCodes}
        nextHref="/platform-admin"
        nextLabel="Continue to console"
      />

      <div className="pa-card">
        <p style={{ margin: "0 0 12px" }}>
          {status.mfaEnabled ? "MFA is active. " : "Once MFA is confirmed, "}
          <Link href="/platform-admin">continue to the console</Link>.
        </p>
        <form action={logoutAdminAction}>
          <button type="submit" className="pa-btn pa-btn-secondary">
            Sign out
          </button>
        </form>
      </div>
    </main>
  );
}
