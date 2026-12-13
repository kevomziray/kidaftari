import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { BrandWordmark } from "@/components/brand";
import { FlashMessage } from "@/components/flash-message";
import { getAdminSession } from "@/lib/platform-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Admin sign in" };

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  if (await getAdminSession()) redirect("/admin");
  const reset = Boolean((await searchParams).reset);

  return (
    <main className="auth-layout">
      <section className="auth-card">
        <span className="auth-brand">
          <BrandWordmark />
        </span>
        <h1>Admin sign in</h1>
        <p>Catalogue and platform management. Shop accounts cannot sign in here.</p>
        {reset ? (
          <FlashMessage message="Password updated. Sign in with the new one." tone="success" />
        ) : null}
        <AdminLoginForm />
        <p className="auth-switch">
          <Link href="/admin/forgot-password">Forgot your password?</Link>
        </p>
      </section>
    </main>
  );
}
