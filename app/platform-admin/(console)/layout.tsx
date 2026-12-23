import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminNav } from "@/components/platform-admin/admin-nav";
import { logoutAdminAction } from "@/app/platform-admin/actions";
import { getAdminActor } from "@/lib/admin/auth";
import { getAdminMfaStatus } from "@/lib/admin/data";
import { ADMIN_NAV, ADMIN_ROLE_LABELS, hasAdminPermission, isAdminRole } from "@/lib/admin/roles";

export const metadata: Metadata = { title: "Console" };

export default async function PlatformAdminConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const actor = await getAdminActor();
  if (!actor) redirect("/platform-admin/login");
  const mfa = await getAdminMfaStatus(actor.id);
  const links = ADMIN_NAV.filter((item) => hasAdminPermission(actor.role, item.permission)).map(
    (item) => ({ href: item.href, label: item.label }),
  );
  const roleLabel = isAdminRole(actor.role) ? ADMIN_ROLE_LABELS[actor.role] : actor.role;

  return (
    <div className="pa-shell">
      <aside className="pa-sidebar">
        <Link href="/platform-admin" className="pa-brand">
          <span className="pa-brand-mark" aria-hidden="true">
            K
          </span>
          <span>
            <strong>KREDOO</strong>
            <small>Platform admin</small>
          </span>
        </Link>
        <AdminNav links={links} />
        <div className="pa-sidebar-footer">
          <div>
            <strong>{actor.name}</strong>
            <div>{roleLabel}</div>
          </div>
          <div>{actor.email}</div>
          <form action={logoutAdminAction}>
            <button type="submit" className="pa-signout">
              Sign out
            </button>
          </form>
        </div>
      </aside>
      <div className="pa-main">
        <div className="pa-topbar">
          <div>
            <strong>Read-only oversight</strong> · core tenant data cannot be changed from this
            console{" "}
            {!mfa.mfaEnabled ? <Link href="/platform-admin/settings/mfa">· Enable MFA</Link> : null}
          </div>
          <div>Times shown in Africa/Dar_es_Salaam (EAT)</div>
        </div>
        <div className="pa-content">{children}</div>
      </div>
    </div>
  );
}
