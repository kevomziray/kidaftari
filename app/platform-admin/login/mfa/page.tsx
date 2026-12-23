import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BrandWordmark } from "@/components/brand";
import { MfaVerifyForm } from "@/components/platform-admin/admin-mfa-forms";
import { getAdminLoginChallenge } from "@/lib/admin/auth";

export const metadata: Metadata = { title: "Verify sign-in" };

export default async function PlatformAdminMfaPage() {
  const challenge = await getAdminLoginChallenge();
  if (!challenge) redirect("/platform-admin/login");
  return (
    <main className="pa-login-page">
      <section className="pa-login-card">
        <Link href="/platform-admin/login" className="auth-brand">
          <BrandWordmark />
        </Link>
        <h1>Two-factor verification</h1>
        <p>
          Enter the code for <strong>{challenge.admin.email}</strong>. This step expires after five
          minutes.
        </p>
        <MfaVerifyForm />
      </section>
    </main>
  );
}
