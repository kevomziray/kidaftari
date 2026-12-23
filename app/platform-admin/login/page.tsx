import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandWordmark } from "@/components/brand";
import { AdminLoginForm } from "@/components/platform-admin/admin-login-form";
import { getAdminActor } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Sign in" };

export default async function PlatformAdminLoginPage() {
  const actor = await getAdminActor();
  if (actor) redirect(actor.mfaEnabled ? "/platform-admin" : "/platform-admin/mfa");
  return (
    <main className="pa-login-page">
      <section className="pa-login-card">
        <Link href="/" className="auth-brand">
          <BrandWordmark />
        </Link>
        <h1>Platform admin</h1>
        <p>
          This is the isolated KREDOO oversight console. It uses a separate administrator identity
          from shop accounts.
        </p>
        <AdminLoginForm />
        <p className="pa-muted" style={{ marginTop: 16, fontSize: 12 }}>
          Access is provisioned by a Platform Owner. There is no self-service admin registration.
        </p>
      </section>
    </main>
  );
}
