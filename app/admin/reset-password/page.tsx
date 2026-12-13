import type { Metadata } from "next";
import Link from "next/link";
import { AdminResetCompleteForm } from "@/components/admin/admin-reset-forms";
import { BrandWordmark } from "@/components/brand";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Enter reset code" };

export default function AdminResetPasswordPage() {
  return (
    <main className="auth-layout">
      <section className="auth-card">
        <span className="auth-brand">
          <BrandWordmark />
        </span>
        <h1>Enter your code</h1>
        <p>
          Type the six-digit code, then choose a new password. Every admin session is signed out.
        </p>
        <AdminResetCompleteForm />
        <p className="auth-switch">
          <Link href="/admin/login">Back to admin sign in</Link>
        </p>
      </section>
    </main>
  );
}
