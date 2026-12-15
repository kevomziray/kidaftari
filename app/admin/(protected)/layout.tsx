import Link from "next/link";
import { adminSignOutAction } from "@/app/actions/admin-auth";
import { requireAdmin } from "@/lib/platform-auth";
import { BrandChip } from "@/components/brand";

export const dynamic = "force-dynamic";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  return (
    <div className="admin-frame">
      <header className="admin-topbar">
        <Link href="/admin" className="brand">
          <BrandChip />
          <span>ADMIN</span>
        </Link>
        <nav className="admin-nav" aria-label="Admin navigation">
          <Link href="/admin">Overview</Link>
          <Link href="/admin/catalogue">Catalogue</Link>
          <Link href="/admin/businesses">Shops</Link>
          <Link href="/admin/insights">Funnel</Link>
          <Link href="/admin/payments">Payments</Link>
          <Link href="/admin/referrals">Referrals</Link>
          <Link href="/admin/email">Email</Link>
        </nav>
        <div className="admin-session">
          <span className="row-subtitle">{session.admin.email}</span>
          <form action={adminSignOutAction}>
            <button className="text-button" type="submit">
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </div>
  );
}
