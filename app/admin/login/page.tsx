import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/components/admin/admin-login-form";
import { getAdminSession } from "@/lib/platform-auth";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  if (await getAdminSession()) redirect("/admin");
  return (
    <main className="auth-layout">
      <section className="auth-card">
        <span className="auth-brand">
          <span className="brand-mark">U</span>
          <span>KREDOO</span>
        </span>
        <h1>Admin sign in</h1>
        <p>Catalogue and platform management. Shop accounts cannot sign in here.</p>
        <AdminLoginForm />
      </section>
    </main>
  );
}
