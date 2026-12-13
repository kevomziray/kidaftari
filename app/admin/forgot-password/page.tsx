import type { Metadata } from "next";
import Link from "next/link";
import { AdminResetRequestForm } from "@/components/admin/admin-reset-forms";
import { BrandWordmark } from "@/components/brand";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin password reset" };

export default function AdminForgotPasswordPage() {
  return (
    <main className="auth-layout">
      <section className="auth-card">
        <span className="auth-brand">
          <BrandWordmark />
        </span>
        <h1>Reset admin password</h1>
        <p>
          Enter the admin email. If a recovery phone is set, a code arrives by SMS. Otherwise
          generate one on the server with <code>pnpm admin:reset-code</code>.
        </p>
        <AdminResetRequestForm />
        <p className="auth-switch">
          <Link href="/admin/login">Back to admin sign in</Link>
        </p>
      </section>
    </main>
  );
}
